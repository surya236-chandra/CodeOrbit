import type { LanguageRuntimeDto, MvpLanguageId } from '@codeorbit/shared';
import { AppError } from '../../core/errors/AppError.js';
import type { LanguageDoc } from './model.js';
import type { LanguagesRepository } from './repository.js';

export interface LanguageVerifier {
  verifyLanguage(language: MvpLanguageId): Promise<{ verified: boolean; reason?: string }>;
}

function toLanguageDto(doc: LanguageDoc): LanguageRuntimeDto {
  const available = doc.enabled && doc.verifiedAt !== null;
  return {
    id: doc.id,
    displayName: doc.displayName,
    image: doc.image,
    runtimeVersion: doc.runtimeVersion,
    enabled: doc.enabled,
    status: available ? 'available' : 'unavailable',
    verifiedAt: doc.verifiedAt ? doc.verifiedAt.toISOString() : null,
    limits: {
      timeoutSec: doc.limits.timeoutSec,
      memoryMb: doc.limits.memoryMb,
      outputKb: doc.limits.outputKb,
      pidsLimit: doc.limits.pidsLimit,
      cpus: doc.limits.cpus
    }
  };
}

export class LanguagesService {
  constructor(private readonly repo: LanguagesRepository) {}

  async listLanguages(): Promise<LanguageRuntimeDto[]> {
    await this.repo.ensureSeeded();
    const docs = await this.repo.listAll();
    return docs.map(toLanguageDto);
  }

  /**
   * Returns a runtime ONLY when both `enabled` AND `verifiedAt !== null` (AH-04 / EC-016).
   */
  async assertLanguageAvailable(id: MvpLanguageId): Promise<LanguageRuntimeDto> {
    await this.repo.ensureSeeded();
    const doc = await this.repo.findById(id);
    if (!doc || !doc.enabled || doc.verifiedAt === null) {
      throw new AppError(
        'LANGUAGE_UNAVAILABLE',
        `Runtime "${id}" is currently unavailable or unverified`
      );
    }
    return toLanguageDto(doc);
  }

  async verifyRuntime(
    id: MvpLanguageId,
    verifier: LanguageVerifier
  ): Promise<{ language: LanguageRuntimeDto; reason?: string }> {
    await this.repo.ensureSeeded();
    const res = await verifier.verifyLanguage(id);
    const updated = await this.repo.setVerified(id, res.verified ? new Date() : null);
    if (!updated) {
      throw new AppError('LANGUAGE_UNAVAILABLE', `Unknown language "${id}"`);
    }
    return { language: toLanguageDto(updated), reason: res.reason };
  }

  async setEnabled(id: MvpLanguageId, enabled: boolean): Promise<LanguageRuntimeDto> {
    await this.repo.ensureSeeded();
    const updated = await this.repo.setEnabled(id, enabled);
    if (!updated) {
      throw new AppError('LANGUAGE_UNAVAILABLE', `Unknown language "${id}"`);
    }
    return toLanguageDto(updated);
  }
}
