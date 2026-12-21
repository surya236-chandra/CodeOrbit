import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeEmail } from '@codeorbit/shared';
import dotenv from 'dotenv';
import { z } from 'zod';
import { parseEnv } from '../config/env.js';
import { recordAuditLog } from '../core/audit/auditLog.model.js';
import { connectMongo, disconnectMongo } from '../core/db/mongo.js';
import { hashPassword } from '../core/security/password.js';
import { AuthRepository } from '../modules/auth/index.js';

const currentFile = fileURLToPath(import.meta.url);
dotenv.config({ path: path.resolve(path.dirname(currentFile), '../../..', '.env') });
dotenv.config();

function parseArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= process.argv.length) return undefined;
  return process.argv[idx + 1]?.trim();
}

/**
 * CLI-only admin bootstrap script (Phase 8.1 / TC-SEC-P8-01).
 * CodeOrbit intentionally NEVER exposes an HTTP endpoint to create or self-promote an admin.
 *
 * Usage:
 *   ADMIN_SEED_EMAIL=admin@example.com ADMIN_SEED_PASSWORD=... npm run seed:admin
 *   or: npm run seed:admin -- --email existing@example.com [--name "Admin Name"]
 */
async function main(): Promise<void> {
  const env = parseEnv(process.env);
  const rawEmail = parseArg('--email') ?? process.env.ADMIN_SEED_EMAIL ?? '';
  const name = parseArg('--name') ?? process.env.ADMIN_SEED_NAME ?? 'CodeOrbit Admin';
  const rawPassword = process.env.ADMIN_SEED_PASSWORD ?? '';

  if (!rawEmail) {
    console.error('Usage: npm run seed:admin -- --email <email> [--name <name>]');
    console.error('Set ADMIN_SEED_PASSWORD in env when creating a brand-new admin user.');
    process.exit(1);
  }

  const parsedEmail = z.string().trim().email().safeParse(rawEmail);
  if (!parsedEmail.success) {
    console.error(`Invalid email: ${parsedEmail.error.issues[0]?.message ?? 'Malformed email'}`);
    process.exit(1);
  }
  const normalized = normalizeEmail(parsedEmail.data);

  await connectMongo(env.MONGODB_URI);
  try {
    const repo = new AuthRepository();
    const existing = await repo.findUserByEmail(normalized.email);
    let passwordHash: string | undefined;

    if (!existing) {
      if (rawPassword.length < 12 || rawPassword.length > 128) {
        console.error(
          'ADMIN_SEED_PASSWORD must be 12-128 characters when creating a new admin account.'
        );
        process.exit(1);
      }
      passwordHash = await hashPassword(rawPassword);
    }

    const result = await repo.upsertCliAdminUser({
      name,
      email: normalized.email,
      emailCanonical: normalized.emailCanonical,
      passwordHash
    });

    await recordAuditLog({
      actorId: result.user._id.toString(),
      action: result.created ? 'admin.cli_seed_created' : 'admin.cli_seed_promoted',
      resourceId: result.user._id.toString(),
      ip: 'cli',
      meta: { email: result.user.email }
    });

    console.warn(
      result.created
        ? `OK Created admin user ${result.user.email} (${result.user._id.toString()})`
        : `OK Promoted existing user ${result.user.email} to admin (${result.user._id.toString()})`
    );
  } finally {
    await disconnectMongo();
  }
}

void main();
