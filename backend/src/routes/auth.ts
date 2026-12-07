import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import {
  authenticate,
  hashPassword,
  issueAccessToken,
  verifyPassword,
} from "../middleware/auth.js";
import { authRateLimiter } from "../middleware/rateLimit.js";
import { validateBody } from "../middleware/validate.js";
import { Errors } from "../utils/errors.js";
import { sanitizeText } from "../utils/sanitize.js";
import { env } from "../config/env.js";

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(80),
  password: z.string().min(8).max(128),
  role: z.enum(["USER", "CHEF"]).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

authRouter.post("/register", authRateLimiter, validateBody(registerSchema), async (req, res, next) => {
  try {
    const email = req.body.email.toLowerCase().trim();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return next(Errors.conflict("Email is already registered"));
    }

    const passwordHash = await hashPassword(req.body.password);
    const user = await prisma.user.create({
      data: {
        email,
        name: sanitizeText(req.body.name),
        passwordHash,
        role: req.body.role ?? "USER",
      },
      select: { id: true, email: true, name: true, role: true },
    });

    const token = issueAccessToken({ sub: user.id, email: user.email, role: user.role });
    res.status(201).json({ user, token });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/login", authRateLimiter, validateBody(loginSchema), async (req, res, next) => {
  try {
    const email = req.body.email.toLowerCase().trim();
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user?.passwordHash) {
      return next(Errors.unauthorized("Invalid email or password"));
    }
    const valid = await verifyPassword(req.body.password, user.passwordHash);
    if (!valid) {
      return next(Errors.unauthorized("Invalid email or password"));
    }

    const token = issueAccessToken({ sub: user.id, email: user.email, role: user.role });
    res.status(200).json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
      token,
    });
  } catch (err) {
    next(err);
  }
});

// OAuth 2.0 GitHub authorization URL generator
authRouter.get("/oauth/github", (_req, res) => {
  const params = new URLSearchParams({
    client_id: env.OAUTH_GITHUB_CLIENT_ID,
    scope: "read:user user:email",
  });
  res.status(200).json({
    authorizationUrl: `https://github.com/login/oauth/authorize?${params.toString()}`,
  });
});

// OAuth 2.0 callback handler (exchanges code for user profile and issues JWT)
authRouter.post("/oauth/github/callback", authRateLimiter, async (req, res, next) => {
  try {
    const { code } = z.object({ code: z.string().min(1) }).parse(req.body);
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: env.OAUTH_GITHUB_CLIENT_ID,
        client_secret: env.OAUTH_GITHUB_CLIENT_SECRET,
        code,
      }),
    });
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      return next(Errors.unauthorized("OAuth code exchange failed"));
    }

    const profileRes = await fetch("https://api.github.com/user", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const profile = (await profileRes.json()) as { id: number; email?: string; login: string; name?: string };
    const email = profile.email ?? `${profile.login}@users.noreply.github.com`;

    const user = await prisma.user.upsert({
      where: { email },
      update: { oauthProvider: "github", oauthId: String(profile.id) },
      create: {
        email,
        name: sanitizeText(profile.name ?? profile.login),
        oauthProvider: "github",
        oauthId: String(profile.id),
      },
      select: { id: true, email: true, name: true, role: true },
    });

    const token = issueAccessToken({ sub: user.id, email: user.email, role: user.role });
    res.status(200).json({ user, token });
  } catch (err) {
    next(err);
  }
});

authRouter.get("/me", authenticate, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.sub },
      select: { id: true, email: true, name: true, role: true, createdAt: true },
    });
    if (!user) return next(Errors.notFound("User not found"));
    res.status(200).json({ user });
  } catch (err) {
    next(err);
  }
});
