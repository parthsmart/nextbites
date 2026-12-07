# Product Requirements Document (PRD) — NextBites

## 1. Overview
NextBites is a full-stack recipe discovery and meal-kit ordering platform combining a Next.js App Router frontend (with SSR) and an Express + TypeScript + PostgreSQL/Prisma backend.

## 2. User Roles
- **USER**: Browse/search recipes, read reviews, purchase meal kits via Stripe Checkout.
- **CHEF**: Create and manage own recipes, upload recipe cover images.
- **ADMIN**: Full moderation and catalog management.

## 3. Functional Requirements
- **FR-1 (Auth & Security)**: Email/password registration and login (`bcryptjs` + JWT), GitHub OAuth 2.0 flow, RBAC (`USER`, `CHEF`, `ADMIN`), rate limiting, and XSS/injection sanitization.
- **FR-2 (Recipes & SQL)**: Normalized PostgreSQL schema with recipes, ingredients, reviews, and orders; filtering, sorting, category grouping, and top-rated SQL JOIN queries.
- **FR-3 (Caching & Jobs)**: Redis cache-aside on recipe listings with mutation invalidation and `node-cron` scheduled cleanup/cache refresh.
- **FR-4 (Uploads & Payments)**: Multipart image upload (`multer`) with MIME/size checks; Stripe Checkout session creation and signed webhook fulfillment.

## 4. Non-Functional Requirements
- Containerized with Docker & `docker-compose.yml` (PostgreSQL 16, Redis 7, Backend API).
- Environment variables validated at startup via Zod (`src/config/env.ts`).
- Automated unit & API integration tests via Vitest + Supertest.
