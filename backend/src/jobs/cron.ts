import cron from "node-cron";
import { prisma } from "../lib/prisma.js";
import { cacheDel } from "../lib/redis.js";

export function startScheduledJobs(): cron.ScheduledTask[] {
  // Every hour: expire unpaid orders older than 24 hours
  const cleanupJob = cron.schedule("0 * * * *", async () => {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await prisma.order.updateMany({
      where: { status: "PENDING", createdAt: { lt: cutoff } },
      data: { status: "FAILED" },
    });
  });

  // Every 15 minutes: invalidate recipe list cache for fresh leaderboard metrics
  const cacheJob = cron.schedule("*/15 * * * *", async () => {
    await cacheDel("recipes:list:");
  });

  return [cleanupJob, cacheJob];
}
