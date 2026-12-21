export function makeValidRawEnv(
  overrides: Record<string, string | undefined> = {}
): Record<string, string | undefined> {
  return {
    NODE_ENV: 'test',
    PORT: '4000',
    CLIENT_ORIGIN: 'http://localhost:5173',
    API_BASE_URL: 'http://localhost:4000',
    PREVIEW_ORIGIN: 'http://preview.localhost:5174',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/codeorbit_test',
    REDIS_URL: 'redis://127.0.0.1:6379',
    JWT_ACCESS_SECRET: 'test-access-secret-must-be-at-least-32-chars',
    JWT_REFRESH_SECRET: 'test-refresh-secret-must-be-at-least-32-chars',
    CSRF_SECRET: 'test-csrf-secret-must-be-at-least-32-characters',
    ENCRYPTION_KEY_CURRENT: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    ENCRYPTION_KEY_ID: 'v1',
    ENCRYPTION_KEYS_PREVIOUS: '{}',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: '1025',
    EMAIL_FROM: 'noreply@codeorbit.local',
    RUNNER_SERVICE_TOKEN: 'test-runner-token-must-be-at-least-32-chars',
    RUNNER_URL: 'http://127.0.0.1:4100',
    ...overrides
  };
}
