import { Redis } from 'ioredis';

export function createRedisClient(redisUrl: string): Redis {
  const client = new Redis(redisUrl, {
    maxRetriesPerRequest: 1,
    connectTimeout: 3000,
    enableReadyCheck: true,
    lazyConnect: true
  });
  // Prevent Node.js unhandled error event spam; callers inspect pingRedis / catch command failures (EC-019)
  client.on('error', () => {});
  return client;
}

export async function pingRedis(client: Redis, timeoutMs = 2000): Promise<boolean> {
  try {
    const pingPromise = client.ping();
    const timeoutPromise = new Promise<string>((_, reject) => {
      setTimeout(() => reject(new Error('Redis ping timeout')), timeoutMs).unref();
    });
    const pong = await Promise.race([pingPromise, timeoutPromise]);
    return pong === 'PONG';
  } catch {
    return false;
  }
}
