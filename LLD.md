# Low-Level Design (LLD) — NextBites

## 1. Relational Database Schema (`backend/prisma/schema.prisma`)
- `User` (1) ──▶ (N) `Recipe` (`authorId` FK, `onDelete: Cascade`)
- `Recipe` (M) ◀── `RecipeIngredient` ──▶ (N) `Ingredient` (composite PK `[recipeId, ingredientId]`, 3NF)
- `Recipe` (1) ──▶ (N) `Review` (unique `[recipeId, userId]`, index `[recipeId, rating]`)
- `User` (1) ──▶ (N) `Order` (1) ──▶ (N) `OrderItem` ──▶ `Recipe`

## 2. Key Backend Modules
- `src/middleware/auth.ts`: `hashPassword`, `verifyPassword`, `issueAccessToken`, `verifyAccessToken`, `authenticate`, `requireRole`.
- `src/routes/recipes.ts`: `GET /` (Redis cached + `groupBy`), `GET /top-rated` (`$queryRaw` SQL `LEFT JOIN`), `POST /` (`prisma.$transaction` atomic recipe + ingredient upsert).
- `src/routes/orders.ts`: `POST /checkout` (`prisma.$transaction` + Stripe Checkout) & `POST /webhook` (raw body signature verification).
- `src/routes/uploads.ts`: `multer` disk storage with `image/jpeg|png|webp` allowlist and 5 MB limit.

## 3. Testing (`backend/tests/api.test.ts`)
- 8 Vitest + Supertest tests covering bcrypt, JWT, XSS/injection sanitization, Redis cache-aside, `/health`, 401 auth gate, 403 RBAC, and 400 Zod validation.
