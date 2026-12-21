import { Router } from 'express';
import type { LanguagesController } from './controller.js';

export function createLanguagesRouter(controller: LanguagesController): Router {
  const router = Router();
  router.get('/languages', controller.list);
  return router;
}
