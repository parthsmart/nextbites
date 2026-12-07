# High-Level Design (HLD) — NextBites

## 1. System Architecture
```
[Next.js App Router (SSR + Client)]
               │
               ▼ HTTPS / REST
[Express API Server (backend/src/app.ts)]
   ├── Middleware: Helmet, CORS, Rate Limiter, Zod Validator, JWT Auth, RBAC, Error Handler
   ├── Routes: /api/auth, /api/recipes, /api/uploads, /api/orders
   ├── Cache Layer: Redis (cache-aside with in-memory fallback)
   ├── Scheduled Jobs: node-cron (hourly order expiry, 15-min cache refresh)
   └── Integrations: GitHub OAuth 2.0, Stripe Checkout & Webhooks
               │
               ▼ Prisma ORM
     [PostgreSQL 16 (3NF)]
```

## 2. Containerization
- `docker-compose.yml` orchestrates `postgres`, `redis`, and `backend` (`backend/Dockerfile` multi-stage Node 22 Alpine build with `/health` check).
