import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { hashPassword, issueAccessToken, verifyAccessToken, verifyPassword } from "../src/middleware/auth.js";
import { sanitizeText, sanitizeFilename, hasSuspiciousInjectionPattern } from "../src/utils/sanitize.js";
import { cacheGet, cacheSet } from "../src/lib/redis.js";

vi.mock("../src/lib/prisma.js", () => ({
  prisma: {
    user: { findUnique: vi.fn(), create: vi.fn() },
    recipe: {
      findMany: vi.fn().mockResolvedValue([]),
      groupBy: vi.fn().mockResolvedValue([]),
    },
  },
}));

describe("NextBites Auth, Security & API Integration", () => {
  const app = createApp();

  it("hashes and verifies passwords with bcrypt", async () => {
    const hash = await hashPassword("SuperSecret123!");
    expect(hash).not.toBe("SuperSecret123!");
    expect(await verifyPassword("SuperSecret123!", hash)).toBe(true);
    expect(await verifyPassword("WrongPassword", hash)).toBe(false);
  });

  it("issues and verifies JWT tokens with role claims", () => {
    const token = issueAccessToken({ sub: "user_1", email: "chef@nextbites.dev", role: "CHEF" });
    const payload = verifyAccessToken(token);
    expect(payload.sub).toBe("user_1");
    expect(payload.role).toBe("CHEF");
  });

  it("sanitizes XSS payloads and detects injection patterns", () => {
    expect(sanitizeText("<script>alert(1)</script>")).toBe("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(sanitizeFilename("../../etc/passwd")).toBe("._._etc_passwd");
    expect(hasSuspiciousInjectionPattern("SELECT * FROM users; DROP TABLE users")).toBe(true);
  });

  it("stores and retrieves values from cache-aside layer", async () => {
    await cacheSet("test:key", { ok: true }, 30);
    const hit = await cacheGet<{ ok: boolean }>("test:key");
    expect(hit).toEqual({ ok: true });
  });

  it("returns 200 on /health and 401 on protected /api/auth/me without token", async () => {
    const health = await request(app).get("/health");
    expect(health.status).toBe(200);
    expect(health.body.status).toBe("ok");

    const me = await request(app).get("/api/auth/me");
    expect(me.status).toBe(401);
  });

  it("enforces RBAC 403 when USER tries to create a recipe", async () => {
    const userToken = issueAccessToken({ sub: "u1", email: "u@test.dev", role: "USER" });
    const res = await request(app)
      .post("/api/recipes")
      .set("Authorization", `Bearer ${userToken}`)
      .send({
        title: "Spicy Ramen",
        description: "Rich miso broth with handmade noodles.",
        category: "Dinner",
        prepMinutes: 25,
        ingredients: [{ name: "Miso paste", quantity: 2, unit: "tbsp" }],
      });
    expect(res.status).toBe(403);
  });

  it("returns 400 with validation details on invalid login body", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "not-an-email" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
  });

  it("returns 200 on GET /api/recipes", async () => {
    const res = await request(app).get("/api/recipes");
    expect(res.status).toBe(200);
    expect(res.body.recipes).toEqual([]);
  });
});
