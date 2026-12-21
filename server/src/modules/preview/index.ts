import { projectIdParamsSchema } from '@codeorbit/shared';
import {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
  Router
} from 'express';
import { AppError } from '../../core/errors/AppError.js';
import { sendSuccess } from '../../core/http/response.js';
import { createCsrfProtection } from '../../core/security/csrf.js';
import { type RateLimitStore, createRateLimiter } from '../../core/security/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import { type PreviewFilesBridge, type PreviewProjectBridge, PreviewService } from './service.js';

export interface RegisterPreviewOptions {
  projectBridge: PreviewProjectBridge;
  filesBridge: PreviewFilesBridge;
  signingSecret: string;
  clientOrigin: string;
  previewOrigin: string;
  featurePreviewEnabled: boolean;
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  csrfSecret: string;
}

export function registerPreviewModule(options: RegisterPreviewOptions): {
  router: Router;
  service: PreviewService;
} {
  const service = new PreviewService(
    options.projectBridge,
    options.filesBridge,
    options.signingSecret,
    options.clientOrigin,
    options.previewOrigin,
    options.featurePreviewEnabled
  );

  const router = Router();
  const requireCsrf = createCsrfProtection(options.csrfSecret);

  const mintLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'preview-mint',
    limit: 60,
    windowSec: 60
  });
  const assetLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'preview-asset',
    limit: 240,
    windowSec: 60
  });

  router.post(
    '/preview/:projectId/token',
    options.requireAuth,
    requireCsrf,
    mintLimit,
    validate({ params: projectIdParamsSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.mintPreviewToken(
          req.auth.userId,
          String(req.params.projectId)
        );
        sendSuccess(res, result, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/preview/render/:token/*',
    assetLimit,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const token = String(req.params.token ?? '');
        const assetPath = String(req.params[0] ?? 'index.html');
        const rendered = await service.renderPreviewAsset(token, assetPath);
        res.setHeader('Content-Type', rendered.contentType);
        res.setHeader('Content-Security-Policy', rendered.cspHeader);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).send(rendered.body);
      } catch (err) {
        next(err);
      }
    }
  );

  return { router, service };
}

export type { PreviewService } from './service.js';
