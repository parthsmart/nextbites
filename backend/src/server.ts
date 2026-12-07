import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { startScheduledJobs } from "./jobs/cron.js";

const app = createApp();
const jobs = startScheduledJobs();

const server = app.listen(env.PORT, () => {
  console.log(`NextBites API listening on port ${env.PORT}`);
});

process.on("SIGTERM", () => {
  jobs.forEach((j) => j.stop());
  server.close(() => process.exit(0));
});
