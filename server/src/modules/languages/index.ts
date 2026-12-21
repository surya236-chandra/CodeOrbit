import type { Router } from 'express';
import { LanguagesController } from './controller.js';
import { LanguagesRepository } from './repository.js';
import { createLanguagesRouter } from './routes.js';
import { LanguagesService } from './service.js';

export function registerLanguagesModule(): {
  router: Router;
  service: LanguagesService;
} {
  const repository = new LanguagesRepository();
  const service = new LanguagesService(repository);
  const controller = new LanguagesController(service);
  const router = createLanguagesRouter(controller);
  return { router, service };
}

export type { LanguageVerifier, LanguagesService } from './service.js';
