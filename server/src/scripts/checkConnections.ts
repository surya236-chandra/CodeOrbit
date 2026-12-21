import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import nodemailer from 'nodemailer';
import { parseEnv } from '../config/env.js';
import { connectMongo, disconnectMongo, pingMongo } from '../core/db/mongo.js';
import { createRedisClient, pingRedis } from '../core/redis/client.js';

const currentFile = fileURLToPath(import.meta.url);
dotenv.config({ path: path.resolve(path.dirname(currentFile), '../../..', '.env') });
dotenv.config();

async function main(): Promise<void> {
  const env = parseEnv(process.env);
  let allOk = true;

  // 1. MongoDB check
  try {
    await connectMongo(env.MONGODB_URI, 5000);
    const ok = await pingMongo();
    console.warn(ok ? 'OK   MongoDB connected & pinged' : 'FAIL MongoDB ping failed');
    if (!ok) allOk = false;
  } catch (err) {
    allOk = false;
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`FAIL MongoDB connection error: ${msg}`);
  } finally {
    await disconnectMongo();
  }

  // 2. Redis check
  const redis = createRedisClient(env.REDIS_URL);
  try {
    await redis.connect();
    const ok = await pingRedis(redis, 4000);
    console.warn(ok ? 'OK   Redis connected & PONG received' : 'FAIL Redis ping failed');
    if (!ok) allOk = false;
  } catch (err) {
    allOk = false;
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`FAIL Redis connection error: ${msg}`);
  } finally {
    redis.disconnect();
  }

  // 3. Real Nodemailer SMTP protocol handshake (verify)
  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    ...(env.SMTP_USER && env.SMTP_PASS
      ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } }
      : {}),
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000
  });

  try {
    await transporter.verify();
    console.warn(`OK   SMTP verified (EHLO handshake passed) at ${env.SMTP_HOST}:${env.SMTP_PORT}`);
  } catch (err) {
    allOk = false;
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`FAIL SMTP verify error at ${env.SMTP_HOST}:${env.SMTP_PORT}: ${msg}`);
  } finally {
    transporter.close();
  }

  process.exit(allOk ? 0 : 1);
}

void main();
