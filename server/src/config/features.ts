import type { FeatureFlags } from '@codeorbit/shared';
import type { AppEnv } from './env.js';

export function buildFeatureFlags(env: AppEnv): Readonly<FeatureFlags> {
  return Object.freeze({
    FEATURE_EXECUTION: env.FEATURE_EXECUTION,
    FEATURE_TERMINAL: env.FEATURE_TERMINAL,
    FEATURE_AI: env.FEATURE_AI,
    FEATURE_GITHUB_PUSH: env.FEATURE_GITHUB_PUSH,
    FEATURE_EXTENSIONS: env.FEATURE_EXTENSIONS,
    FEATURE_PREVIEW: env.FEATURE_PREVIEW
  });
}
