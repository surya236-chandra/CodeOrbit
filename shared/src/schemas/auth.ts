import { z } from 'zod';
import { ROLES } from '../constants/platform.js';
import {
  hasMixedScriptHomoglyph,
  isDisposableEmailDomain,
  normalizeEmail
} from '../utils/email.js';

export const MAX_PASSWORD_LENGTH = 128;

export const safeEmailSchema = z
  .string()
  .trim()
  .min(3, 'Email is required')
  .max(254, 'Email is too long')
  .refine((val) => !val.includes('\0'), 'Email contains invalid characters')
  .refine(
    (val) => !hasMixedScriptHomoglyph(val),
    'Email contains disallowed mixed-script characters'
  )
  .transform((val) => normalizeEmail(val).email)
  .pipe(z.string().email('Please enter a valid email address'));

export const registrationEmailSchema = safeEmailSchema.refine(
  (val) => !isDisposableEmailDomain(val),
  'Disposable email domains are not permitted'
);

/**
 * Password schema enforcing EC-057 (max 128 chars, zero NUL bytes to prevent hashing DoS).
 */
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(MAX_PASSWORD_LENGTH, `Password must not exceed ${MAX_PASSWORD_LENGTH} characters`)
  .refine((val) => !val.includes('\0'), 'Password contains invalid characters');

export const loginPasswordSchema = z
  .string()
  .min(1, 'Password is required')
  .max(MAX_PASSWORD_LENGTH, `Password must not exceed ${MAX_PASSWORD_LENGTH} characters`)
  .refine((val) => !val.includes('\0'), 'Password contains invalid characters');

export const registerBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters')
      .max(80, 'Name is too long'),
    email: registrationEmailSchema,
    password: passwordSchema,
    timezone: z.string().trim().min(1).max(64).default('UTC')
  })
  .strict();

export const loginBodySchema = z
  .object({
    email: safeEmailSchema,
    password: loginPasswordSchema
  })
  .strict();

export const verifyEmailBodySchema = z
  .object({
    token: z.string().trim().min(16, 'Invalid verification token').max(256)
  })
  .strict();

export const resendVerificationBodySchema = z
  .object({
    email: safeEmailSchema
  })
  .strict();

export const forgotPasswordBodySchema = z
  .object({
    email: safeEmailSchema
  })
  .strict();

export const resetPasswordBodySchema = z
  .object({
    token: z.string().trim().min(16, 'Invalid reset token').max(256),
    password: passwordSchema
  })
  .strict();

export const logoutBodySchema = z
  .object({
    all: z.boolean().optional().default(false)
  })
  .strict();

export const sessionIdParamsSchema = z
  .object({
    sessionId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid session ID')
  })
  .strict();

export const revokeSessionBodySchema = z
  .object({
    confirmSelf: z.boolean().optional().default(false)
  })
  .strict();

export const publicUserSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    email: z.string().email(),
    role: z.enum(ROLES),
    timezone: z.string(),
    emailVerified: z.boolean(),
    status: z.enum(['active', 'suspended', 'deleted']),
    createdAt: z.string()
  })
  .strict();

export const sessionSummarySchema = z
  .object({
    id: z.string(),
    userAgent: z.string(),
    ip: z.string(),
    createdAt: z.string(),
    expiresAt: z.string(),
    isCurrent: z.boolean()
  })
  .strict();

export type RegisterBody = z.infer<typeof registerBodySchema>;
export type LoginBody = z.infer<typeof loginBodySchema>;
export type VerifyEmailBody = z.infer<typeof verifyEmailBodySchema>;
export type ForgotPasswordBody = z.infer<typeof forgotPasswordBodySchema>;
export type ResetPasswordBody = z.infer<typeof resetPasswordBodySchema>;
export type PublicUser = z.infer<typeof publicUserSchema>;
export type SessionSummary = z.infer<typeof sessionSummarySchema>;
