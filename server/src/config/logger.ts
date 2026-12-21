import pino, { type DestinationStream, type Logger } from 'pino';

export const REDACT_PATHS = [
  'password',
  '*.password',
  'passwordHash',
  '*.passwordHash',
  'token',
  '*.token',
  'refreshToken',
  '*.refreshToken',
  'accessToken',
  '*.accessToken',
  'encryptedToken',
  '*.encryptedToken',
  'authorization',
  '*.authorization',
  'req.headers.authorization',
  'req.headers.cookie',
  'cookie',
  '*.cookie',
  'apiKey',
  '*.apiKey',
  'secret',
  '*.secret',
  'privateKey',
  '*.privateKey',
  'SMTP_PASS',
  'BREVO_API_KEY',
  'RESEND_API_KEY',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'CSRF_SECRET',
  'ENCRYPTION_KEY_CURRENT',
  'RUNNER_SERVICE_TOKEN'
] as const;

export function createLogger(
  options: { level?: string; destination?: DestinationStream } = {}
): Logger {
  const pinoOptions: pino.LoggerOptions = {
    level: options.level ?? (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
    redact: {
      paths: [...REDACT_PATHS],
      censor: '[Redacted]'
    },
    base: {
      service: 'codeorbit-server'
    }
  };

  return options.destination ? pino(pinoOptions, options.destination) : pino(pinoOptions);
}
