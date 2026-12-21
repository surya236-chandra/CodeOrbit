import {
  bookmarkIdParamsSchema,
  createBookmarkBodySchema,
  docsQuerySchema
} from '@codeorbit/shared';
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
import { DocsHubService } from './service.js';

export interface RegisterDocsHubOptions {
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  csrfSecret: string;
}

export function registerDocsHubModule(options: RegisterDocsHubOptions): {
  router: Router;
  service: DocsHubService;
} {
  const service = new DocsHubService();
  const router = Router();
  const requireCsrf = createCsrfProtection(options.csrfSecret);

  const readLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'docs-read',
    limit: 120,
    windowSec: 60
  });
  const writeLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'docs-write',
    limit: 60,
    windowSec: 60
  });

  router.get(
    '/docs',
    options.requireAuth,
    readLimit,
    validate({ query: docsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.listDocs(req.auth.userId, {
          q: typeof req.query.q === 'string' ? req.query.q : undefined,
          language: typeof req.query.language === 'string' ? req.query.language : undefined,
          fileName: typeof req.query.fileName === 'string' ? req.query.fileName : undefined
        });
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/docs/bookmarks',
    options.requireAuth,
    readLimit,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const bookmarks = await service.listBookmarks(req.auth.userId);
        sendSuccess(res, { bookmarks }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/docs/bookmarks',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ body: createBookmarkBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const bookmark = await service.addBookmark(req.auth.userId, req.body);
        sendSuccess(res, { bookmark }, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/docs/bookmarks/:bookmarkId',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: bookmarkIdParamsSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.removeBookmark(req.auth.userId, String(req.params.bookmarkId));
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  return { router, service };
}

export type { DocsHubService } from './service.js';
