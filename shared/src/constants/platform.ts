export const ROLES = ['user', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const FEATURE_FLAG_KEYS = [
  'FEATURE_EXECUTION',
  'FEATURE_TERMINAL',
  'FEATURE_AI',
  'FEATURE_GITHUB_PUSH',
  'FEATURE_EXTENSIONS',
  'FEATURE_PREVIEW'
] as const;

export type FeatureFlagKey = (typeof FEATURE_FLAG_KEYS)[number];

export type FeatureFlags = Record<FeatureFlagKey, boolean>;

export const MVP_LANGUAGE_IDS = ['javascript', 'python', 'java', 'cpp'] as const;
export type MvpLanguageId = (typeof MVP_LANGUAGE_IDS)[number];

export const EXECUTION_JOB_STATUSES = [
  'queued',
  'running',
  'succeeded',
  'failed',
  'timeout',
  'memory',
  'cancelled',
  'error'
] as const;

export type ExecutionJobStatus = (typeof EXECUTION_JOB_STATUSES)[number];
