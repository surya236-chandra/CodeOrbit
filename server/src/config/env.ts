import { z } from 'zod';

const booleanFromEnv = z.preprocess((val) => {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const normalized = val.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0' || normalized === '') return false;
  }
  return val;
}, z.boolean());

export const envSchema = z
  .object({
    // App
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    CLIENT_ORIGIN: z.string().url(),
    API_BASE_URL: z.string().url(),
    PREVIEW_ORIGIN: z.string().url(),

    // Database & Cache
    MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
    REDIS_URL: z.string().min(1, 'REDIS_URL is required'),
    UPSTASH_REDIS_REST_URL: z.string().optional().default(''),
    UPSTASH_REDIS_REST_TOKEN: z.string().optional().default(''),

    // Auth
    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
    ACCESS_TTL_MIN: z.coerce.number().int().min(1).max(60).default(15),
    REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    COOKIE_DOMAIN: z.string().min(1).default('localhost'),
    CSRF_SECRET: z.string().min(32, 'CSRF_SECRET must be at least 32 characters'),

    // Crypto (AES-256-GCM 32-byte key as 64 hex chars)
    ENCRYPTION_KEY_CURRENT: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/, 'ENCRYPTION_KEY_CURRENT must be a 64-character hex string'),
    ENCRYPTION_KEY_ID: z.string().min(1).default('v1'),
    ENCRYPTION_KEYS_PREVIOUS: z
      .string()
      .default('{}')
      .refine((raw) => {
        try {
          const parsed: unknown = JSON.parse(raw);
          return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
        } catch {
          return false;
        }
      }, 'ENCRYPTION_KEYS_PREVIOUS must be a valid JSON object'),

    // Email (Dev = Mailpit / Gmail SMTP; Prod = Brevo or Resend HTTPS port 443 per Gap G1 — Railway blocks SMTP on Free/Hobby)
    SMTP_HOST: z.string().min(1),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535),
    SMTP_USER: z.string().optional().default(''),
    SMTP_PASS: z.string().optional().default(''),
    EMAIL_FROM: z.string().email(),
    BREVO_API_KEY: z.string().optional().default(''),
    RESEND_API_KEY: z.string().optional().default(''),

    // GitHub (Phase 5.1 optional until enabled)
    GITHUB_APP_ID: z.string().optional().default(''),
    GITHUB_APP_PRIVATE_KEY: z.string().optional().default(''),
    GITHUB_CLIENT_ID: z.string().optional().default(''),
    GITHUB_CLIENT_SECRET: z.string().optional().default(''),
    GITHUB_WEBHOOK_SECRET: z.string().optional().default(''),

    // AI (Phase 6.2)
    OLLAMA_BASE_URL: z.string().url().default('http://127.0.0.1:11434'),
    AI_DEFAULT_PROVIDER: z.enum(['ollama', 'byo']).default('ollama'),
    AI_DAILY_LIMIT: z.coerce.number().int().min(0).max(10000).default(50),
    AI_BYO_API_KEY: z.string().optional().default(''),
    AI_BYO_BASE_URL: z
      .string()
      .optional()
      .default('https://generativelanguage.googleapis.com/v1beta/openai'),
    AI_BYO_MODEL: z.string().optional().default('gemini-3.5-flash-lite'),
    AI_GROQ_API_KEY: z.string().optional().default(''),
    AI_GROQ_BASE_URL: z.string().optional().default('https://api.groq.com/openai/v1'),
    AI_GROQ_MODEL: z.string().optional().default('openai/gpt-oss-120b'),

    // Runner (Phase 3 — API communicates via service token, never docker.sock)
    RUNNER_SERVICE_TOKEN: z.string().min(32, 'RUNNER_SERVICE_TOKEN must be at least 32 characters'),
    RUNNER_URL: z.string().url(),

    // Cloud Firecracker Sandbox (Vercel Sandbox SDK — ADR-008 Firecracker upgrade path)
    SANDBOX_PROVIDER: z.enum(['auto', 'docker', 'vercel']).default('auto'),
    VERCEL_TOKEN: z.string().optional().default(''),
    VERCEL_TEAM_ID: z.string().optional().default(''),
    VERCEL_PROJECT_ID: z.string().optional().default(''),
    VERCEL_SANDBOX_REGION: z.string().optional().default('bom1'),
    VERCEL_BASE_SANDBOX_NAME: z.string().optional().default('codeorbit-base-runtimes'),

    // Limits (PROJECT_PLAN.md §18 & §27)
    LIMIT_PROJECTS_PER_USER: z.coerce.number().int().min(1).max(1000).default(10),
    LIMIT_STORAGE_MB_PER_USER: z.coerce.number().int().min(1).max(10240).default(25),
    LIMIT_MAX_FILE_KB: z.coerce.number().int().min(1).max(2048).default(256),
    LIMIT_CONCURRENT_EXEC_PER_USER: z.coerce.number().int().min(1).max(20).default(1),
    LIMIT_DAILY_EXECUTIONS: z.coerce.number().int().min(1).max(10000).default(100),
    LIMIT_EXEC_TIMEOUT_SEC: z.coerce.number().int().min(1).max(60).default(10),
    LIMIT_EXEC_MEMORY_MB: z.coerce.number().int().min(64).max(4096).default(256),
    LIMIT_OUTPUT_KB: z.coerce.number().int().min(1).max(1024).default(64),
    LIMIT_TERMINAL_SESSIONS: z.coerce.number().int().min(1).max(5).default(1),
    LIMIT_TERMINAL_IDLE_MIN: z.coerce.number().int().min(1).max(60).default(5),

    // Feature Flags (ADR-012)
    FEATURE_EXECUTION: booleanFromEnv.default(false),
    FEATURE_TERMINAL: booleanFromEnv.default(false),
    FEATURE_AI: booleanFromEnv.default(false),
    FEATURE_GITHUB_PUSH: booleanFromEnv.default(false),
    FEATURE_EXTENSIONS: booleanFromEnv.default(false),
    FEATURE_PREVIEW: booleanFromEnv.default(false)
  })
  .superRefine((data, ctx) => {
    if (data.FEATURE_PREVIEW && data.PREVIEW_ORIGIN === data.CLIENT_ORIGIN) {
      ctx.addIssue({
        code: 'custom',
        path: ['PREVIEW_ORIGIN'],
        message: 'PREVIEW_ORIGIN must be a distinct origin from CLIENT_ORIGIN (EC-047)'
      });
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(raw: Record<string, string | undefined>): AppEnv {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '<root>'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration (EC-051):\n${formatted}`);
  }
  return result.data;
}

export function loadEnvOrExit(raw: Record<string, string | undefined> = process.env): AppEnv {
  try {
    return parseEnv(raw);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
