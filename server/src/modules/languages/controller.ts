import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../core/http/response.js';
import type { LanguagesService } from './service.js';

export class LanguagesController {
  constructor(private readonly languagesService: LanguagesService) {}

  list = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const languages = await this.languagesService.listLanguages();
      sendSuccess(res, { languages }, 200);
    } catch (err) {
      next(err);
    }
  };
}
