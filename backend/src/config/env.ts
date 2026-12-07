import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1).default("postgresql://postgres:postgres@localhost:5432/nextbites?schema=public"),
  REDIS_URL: z.string().min(1).default("redis://localhost:6379"),
  JWT_SECRET: z.string().min(16).default("dev-only-jwt-secret-change-in-production"),
  JWT_EXPIRES_IN: z.string().default("1d"),
  OAUTH_GITHUB_CLIENT_ID: z.string().default("demo-client-id"),
  OAUTH_GITHUB_CLIENT_SECRET: z.string().default("demo-client-secret"),
  STRIPE_SECRET_KEY: z.string().default("sk_test_demo"),
  STRIPE_WEBHOOK_SECRET: z.string().default("whsec_demo"),
  UPLOAD_DIR: z.string().default("./uploads"),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
});

export const env = envSchema.parse(process.env);
