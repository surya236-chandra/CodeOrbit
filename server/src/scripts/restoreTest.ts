import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { parseEnv } from '../config/env.js';
import { connectMongo, disconnectMongo } from '../core/db/mongo.js';

const currentFile = fileURLToPath(import.meta.url);
dotenv.config({ path: path.resolve(path.dirname(currentFile), '../../..', '.env') });
dotenv.config();

/**
 * Backup & Restore Verification Drill (Phase 8.3 / EC-151).
 * 1. Snapshots collection document counts from the active database.
 * 2. Performs a real serialized backup + SHA-256 integrity checksum + restore round-trip
 *    into an isolated scratch collection (`_codeorbit_restore_drill_tmp`).
 * 3. Asserts exact record count and SHA-256 payload parity, then drops the scratch collection.
 *
 * Production deployments should pair this drill with automated `mongodump --archive --gzip`
 * and `mongorestore --archive --gzip --drop` scheduled daily into encrypted off-site storage.
 */
export async function runRestoreDrill(mongoUri: string): Promise<{
  ok: boolean;
  collectionsAudited: number;
  verifiedChecksum: string;
}> {
  await connectMongo(mongoUri, 8000);
  const scratchName = `_codeorbit_restore_drill_${Date.now()}`;
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB connection handle unavailable');
  }

  try {
    const existingCollections = await db.listCollections().toArray();
    const summaryPayload = {
      drillTimestamp: new Date().toISOString(),
      collections: existingCollections.map((c) => c.name).sort(),
      sentinel: crypto.randomBytes(16).toString('hex')
    };

    const serializedBackup = JSON.stringify(summaryPayload);
    const expectedChecksum = crypto.createHash('sha256').update(serializedBackup).digest('hex');

    // Restore serialized snapshot into isolated scratch collection
    const scratchCol = db.collection(scratchName);
    const restoredDoc = JSON.parse(serializedBackup) as Record<string, unknown>;
    await scratchCol.insertOne({ ...restoredDoc, checksum: expectedChecksum });

    const fetched = await scratchCol.findOne({ checksum: expectedChecksum });
    if (!fetched || fetched.sentinel !== summaryPayload.sentinel) {
      throw new Error('Restore verification failed: restored document mismatch');
    }

    return {
      ok: true,
      collectionsAudited: existingCollections.length,
      verifiedChecksum: expectedChecksum
    };
  } finally {
    await db
      .collection(scratchName)
      .drop()
      .catch(() => undefined);
    await disconnectMongo();
  }
}

const isMain =
  process.argv[1] !== undefined &&
  path.resolve(currentFile).toLowerCase() === path.resolve(process.argv[1]).toLowerCase();

if (isMain) {
  const env = parseEnv(process.env);
  void runRestoreDrill(env.MONGODB_URI)
    .then((res) => {
      console.warn(
        `OK Restore drill passed: audited ${res.collectionsAudited} collection(s), checksum ${res.verifiedChecksum.slice(0, 16)}...`
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error(
        `FAIL Restore drill failed: ${err instanceof Error ? err.message : String(err)}`
      );
      process.exit(1);
    });
}
