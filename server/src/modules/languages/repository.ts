import type { LanguageLimitsDto, MvpLanguageId } from '@codeorbit/shared';
import { type LanguageDoc, LanguageModel } from './model.js';

export interface LanguageSeedEntry {
  id: MvpLanguageId;
  displayName: string;
  image: string;
  runtimeVersion: string;
  limits: LanguageLimitsDto;
}

export const DEFAULT_LANGUAGE_SEEDS: readonly LanguageSeedEntry[] = [
  {
    id: 'javascript',
    displayName: 'JavaScript (Node.js)',
    image: 'node:22-alpine',
    runtimeVersion: 'Node.js 22',
    limits: { timeoutSec: 10, memoryMb: 256, outputKb: 64, pidsLimit: 64, cpus: 1 }
  },
  {
    id: 'python',
    displayName: 'Python 3',
    image: 'python:3.12-alpine',
    runtimeVersion: 'Python 3.12',
    limits: { timeoutSec: 10, memoryMb: 256, outputKb: 64, pidsLimit: 64, cpus: 1 }
  },
  {
    id: 'java',
    displayName: 'Java 21 (OpenJDK)',
    image: 'eclipse-temurin:21-jdk-alpine',
    runtimeVersion: 'OpenJDK 21',
    limits: { timeoutSec: 10, memoryMb: 512, outputKb: 64, pidsLimit: 96, cpus: 1 }
  },
  {
    id: 'cpp',
    displayName: 'C++ 17 (GCC)',
    image: 'gcc:14-bookworm',
    runtimeVersion: 'GCC 14 (C++17)',
    limits: { timeoutSec: 10, memoryMb: 256, outputKb: 64, pidsLimit: 64, cpus: 1 }
  }
];

export class LanguagesRepository {
  async ensureSeeded(): Promise<void> {
    for (const seed of DEFAULT_LANGUAGE_SEEDS) {
      await LanguageModel.updateOne(
        { id: seed.id },
        {
          $setOnInsert: {
            id: seed.id,
            displayName: seed.displayName,
            image: seed.image,
            runtimeVersion: seed.runtimeVersion,
            limits: seed.limits,
            enabled: true,
            verifiedAt: null
          }
        },
        { upsert: true }
      ).exec();
    }
  }

  async listAll(): Promise<LanguageDoc[]> {
    return LanguageModel.find({}).sort({ id: 1 }).exec();
  }

  async findById(id: MvpLanguageId): Promise<LanguageDoc | null> {
    return LanguageModel.findOne({ id }).exec();
  }

  async setVerified(id: MvpLanguageId, verifiedAt: Date | null): Promise<LanguageDoc | null> {
    return LanguageModel.findOneAndUpdate(
      { id },
      { $set: { verifiedAt } },
      { returnDocument: 'after' }
    ).exec();
  }

  async setEnabled(id: MvpLanguageId, enabled: boolean): Promise<LanguageDoc | null> {
    return LanguageModel.findOneAndUpdate(
      { id },
      { $set: { enabled } },
      { returnDocument: 'after' }
    ).exec();
  }
}
