import type { NextFunction, Request, Response } from 'express';
import type { AppEnv } from '../../config/env.js';
import { AppError } from '../../core/errors/AppError.js';
import { sendSuccess } from '../../core/http/response.js';
import { generateCsrfToken, setCsrfCookie } from '../../core/security/csrf.js';
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../../middleware/auth.js';
import type { AuthService, RequestMeta } from './service.js';

function extractMeta(req: Request): RequestMeta {
  return {
    ip: req.ip ?? req.socket.remoteAddress ?? 'unknown',
    userAgent: req.header('user-agent') ?? 'unknown'
  };
}

export class AuthController {
  private readonly isProd: boolean;
  private readonly cookieSameSite: 'lax' | 'none';

  constructor(
    private readonly authService: AuthService,
    private readonly env: AppEnv
  ) {
    this.isProd = env.NODE_ENV === 'production';
    let crossSite = false;
    if (this.isProd) {
      try {
        crossSite = new URL(env.CLIENT_ORIGIN).hostname !== new URL(env.API_BASE_URL).hostname;
      } catch {
        crossSite = false;
      }
    }
    this.cookieSameSite = crossSite ? 'none' : 'lax';
  }

  private resolveSameSite(req?: Request): 'lax' | 'none' {
    // When requests are proxied same-origin via Vercel (/api/* -> Railway), issue strict
    // first-party SameSite=Lax cookies so Incognito/Safari never treat them as third-party.
    if (req && req.header('x-vercel-id')) {
      return 'lax';
    }
    return this.cookieSameSite;
  }

  private cookieDomainOption(sameSite: 'lax' | 'none'): { domain?: string } {
    // Host-only cookies work safely both cross-site and via Vercel same-origin rewrites
    if (sameSite === 'none' || this.cookieSameSite === 'none') return {};
    return this.env.COOKIE_DOMAIN && this.env.COOKIE_DOMAIN !== 'localhost'
      ? { domain: this.env.COOKIE_DOMAIN }
      : {};
  }

  private setAuthCookies(
    req: Request,
    res: Response,
    accessToken: string,
    refreshToken: string
  ): string {
    const sameSite = this.resolveSameSite(req);
    const domainOpt = this.cookieDomainOption(sameSite);
    res.cookie(ACCESS_COOKIE_NAME, accessToken, {
      httpOnly: true,
      secure: this.isProd,
      sameSite,
      path: '/',
      maxAge: this.env.ACCESS_TTL_MIN * 60 * 1000,
      ...domainOpt
    });

    res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
      httpOnly: true,
      secure: this.isProd,
      sameSite,
      path: '/api/v1/auth',
      maxAge: this.env.REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
      ...domainOpt
    });

    const csrfToken = generateCsrfToken(this.env.CSRF_SECRET);
    setCsrfCookie(res, csrfToken, {
      secure: this.isProd,
      sameSite,
      domain: domainOpt.domain
    });
    return csrfToken;
  }

  private clearAuthCookies(req: Request, res: Response): void {
    const sameSite = this.resolveSameSite(req);
    const domainOpt = this.cookieDomainOption(sameSite);
    res.clearCookie(ACCESS_COOKIE_NAME, {
      path: '/',
      secure: this.isProd,
      sameSite,
      ...domainOpt
    });
    res.clearCookie(REFRESH_COOKIE_NAME, {
      path: '/api/v1/auth',
      secure: this.isProd,
      sameSite,
      ...domainOpt
    });
  }

  csrf = (req: Request, res: Response): void => {
    const sameSite = this.resolveSameSite(req);
    const domainOpt = this.cookieDomainOption(sameSite);
    const csrfToken = generateCsrfToken(this.env.CSRF_SECRET);
    setCsrfCookie(res, csrfToken, {
      secure: this.isProd,
      sameSite,
      domain: domainOpt.domain
    });
    sendSuccess(res, { csrfToken }, 200);
  };

  register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.authService.register(req.body, extractMeta(req));
      sendSuccess(res, result, 201);
    } catch (err) {
      next(err);
    }
  };

  verifyEmail = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.authService.verifyEmail(req.body.token, extractMeta(req));
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };

  resendVerification = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.authService.resendVerification(req.body.email);
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };

  login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const issued = await this.authService.login(req.body, extractMeta(req));
      const csrfToken = this.setAuthCookies(req, res, issued.accessToken, issued.refreshToken);
      sendSuccess(res, { user: issued.user, csrfToken }, 200);
    } catch (err) {
      next(err);
    }
  };

  refresh = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const rawRefresh =
        typeof req.cookies?.[REFRESH_COOKIE_NAME] === 'string'
          ? req.cookies[REFRESH_COOKIE_NAME]
          : '';
      const issued = await this.authService.refresh(rawRefresh, extractMeta(req));
      const csrfToken = this.setAuthCookies(req, res, issued.accessToken, issued.refreshToken);
      sendSuccess(res, { user: issued.user, csrfToken }, 200);
    } catch (err) {
      if (
        err instanceof AppError &&
        (err.code === 'TOKEN_REUSED' || err.code === 'UNAUTHENTICATED')
      ) {
        this.clearAuthCookies(req, res);
      }
      next(err);
    }
  };

  logout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError('UNAUTHENTICATED');
      }
      const result = await this.authService.logout(
        req.auth.userId,
        req.auth.sessionId,
        Boolean(req.body?.all),
        extractMeta(req)
      );
      this.clearAuthCookies(req, res);
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };

  forgotPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.authService.forgotPassword(req.body.email, extractMeta(req));
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };

  resetPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.authService.resetPassword(req.body, extractMeta(req));
      this.clearAuthCookies(req, res);
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };

  me = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError('UNAUTHENTICATED');
      }
      const result = await this.authService.getMe(req.auth.userId, req.auth.sessionId);
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };

  listSessions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError('UNAUTHENTICATED');
      }
      const sessions = await this.authService.listSessions(req.auth.userId, req.auth.sessionId);
      sendSuccess(res, { sessions }, 200);
    } catch (err) {
      next(err);
    }
  };

  revokeSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError('UNAUTHENTICATED');
      }
      const sessionId = String(req.params.sessionId ?? '');
      const result = await this.authService.revokeSession(
        req.auth.userId,
        req.auth.sessionId,
        sessionId,
        Boolean(req.body?.confirmSelf),
        extractMeta(req)
      );
      if (result.revokedCurrent) {
        this.clearAuthCookies(req, res);
      }
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };
}
