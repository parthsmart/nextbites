import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env.js";
import { apiRateLimiter } from "./middleware/rateLimit.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { authRouter } from "./routes/auth.js";
import { recipesRouter } from "./routes/recipes.js";
import { uploadsRouter } from "./routes/uploads.js";
import { ordersRouter } from "./routes/orders.js";

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
  app.use(apiRateLimiter);

  // Stripe webhook requires raw body before json parser
  app.use("/api/orders/webhook", ordersRouter);
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req, res) => {
    res.status(200).json({ status: "ok", service: "nextbites-backend" });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/recipes", recipesRouter);
  app.use("/api/uploads", uploadsRouter);
  app.use("/api/orders", ordersRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found" } });
  });

  app.use(errorHandler);
  return app;
}
