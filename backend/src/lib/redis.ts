import { Redis } from "ioredis";
import { env } from "../config/env.js";

const memoryFallback = new Map<string, { value: string; expiresAt: number }>();

let redisClient: Redis | null = null;
if (env.NODE_ENV !== "test") {
  redisClient = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
  });
  redisClient.on("error", () => {
    // Graceful fallback when Redis is unavailable locally
  });
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  if (redisClient && redisClient.status === "ready") {
    const raw = await redisClient.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  }
  const entry = memoryFallback.get(key);
  if (!entry || entry.expiresAt < Date.now()) {
    memoryFallback.delete(key);
    return null;
  }
  return JSON.parse(entry.value) as T;
}

export async function cacheSet(key: string, value: unknown, ttlSeconds = 60): Promise<void> {
  const serialized = JSON.stringify(value);
  if (redisClient && redisClient.status === "ready") {
    await redisClient.set(key, serialized, "EX", ttlSeconds);
    return;
  }
  memoryFallback.set(key, { value: serialized, expiresAt: Date.now() + ttlSeconds * 1000 });
}

export async function cacheDel(prefix: string): Promise<void> {
  if (redisClient && redisClient.status === "ready") {
    const keys = await redisClient.keys(`${prefix}*`);
    if (keys.length) await redisClient.del(...keys);
    return;
  }
  for (const k of memoryFallback.keys()) {
    if (k.startsWith(prefix)) memoryFallback.delete(k);
  }
}
