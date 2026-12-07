import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { cacheDel, cacheGet, cacheSet } from "../lib/redis.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { Errors } from "../utils/errors.js";
import { hasSuspiciousInjectionPattern, sanitizeText } from "../utils/sanitize.js";

export const recipesRouter = Router();

const createRecipeSchema = z.object({
  title: z.string().min(3).max(120),
  description: z.string().min(10).max(2000),
  category: z.string().min(2).max(40),
  prepMinutes: z.number().int().min(1).max(600),
  priceCents: z.number().int().min(0).default(0),
  ingredients: z
    .array(
      z.object({
        name: z.string().min(1).max(60),
        quantity: z.number().positive(),
        unit: z.string().min(1).max(20),
      }),
    )
    .min(1),
});

recipesRouter.get("/", async (req, res, next) => {
  try {
    const category = typeof req.query.category === "string" ? req.query.category : undefined;
    const search = typeof req.query.q === "string" ? req.query.q.trim() : undefined;
    const sort = req.query.sort === "prep" ? "prepMinutes" : "createdAt";
    const cacheKey = `recipes:list:${category ?? "all"}:${search ?? ""}:${sort}`;

    const cached = await cacheGet(cacheKey);
    if (cached) {
      res.status(200).json({ source: "cache", ...cached });
      return;
    }

    const recipes = await prisma.recipe.findMany({
      where: {
        published: true,
        ...(category ? { category } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: "insensitive" } },
                { description: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: { [sort]: sort === "prepMinutes" ? "asc" : "desc" },
      include: {
        author: { select: { id: true, name: true } },
        ingredients: { include: { ingredient: true } },
        _count: { select: { reviews: true } },
      },
      take: 30,
    });

    const statsByCategory = await prisma.recipe.groupBy({
      by: ["category"],
      _count: { _all: true },
      _avg: { prepMinutes: true },
      orderBy: { category: "asc" },
    });

    const payload = { recipes, statsByCategory };
    await cacheSet(cacheKey, payload, 60);
    res.status(200).json({ source: "database", ...payload });
  } catch (err) {
    next(err);
  }
});

// Explicit SQL JOIN query for top-rated recipes
recipesRouter.get("/top-rated", async (_req, res, next) => {
  try {
    const rows = await prisma.$queryRaw<
      Array<{ id: string; title: string; category: string; avg_rating: number; review_count: bigint }>
    >`
      SELECT r.id, r.title, r.category,
             COALESCE(AVG(rv.rating), 0)::float AS avg_rating,
             COUNT(rv.id) AS review_count
      FROM "Recipe" r
      LEFT JOIN "Review" rv ON rv."recipeId" = r.id
      WHERE r.published = true
      GROUP BY r.id, r.title, r.category
      ORDER BY avg_rating DESC, review_count DESC
      LIMIT 10
    `;
    res.status(200).json({
      recipes: rows.map((r) => ({ ...r, review_count: Number(r.review_count) })),
    });
  } catch (err) {
    next(err);
  }
});

recipesRouter.post(
  "/",
  authenticate,
  requireRole("CHEF", "ADMIN"),
  validateBody(createRecipeSchema),
  async (req, res, next) => {
    try {
      if (hasSuspiciousInjectionPattern(req.body.title + req.body.description)) {
        return next(Errors.badRequest("Potentially unsafe input detected"));
      }

      const slug = `${req.body.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")}-${Date.now()}`;

      // Atomic transaction: create recipe + upsert normalized ingredients + link join rows
      const created = await prisma.$transaction(async (tx) => {
        const recipe = await tx.recipe.create({
          data: {
            title: sanitizeText(req.body.title),
            slug,
            description: sanitizeText(req.body.description),
            category: sanitizeText(req.body.category),
            prepMinutes: req.body.prepMinutes,
            priceCents: req.body.priceCents,
            authorId: req.user!.sub,
          },
        });

        for (const item of req.body.ingredients) {
          const cleanName = sanitizeText(item.name).toLowerCase();
          const ingredient = await tx.ingredient.upsert({
            where: { name: cleanName },
            update: {},
            create: { name: cleanName, unitType: sanitizeText(item.unit) },
          });
          await tx.recipeIngredient.create({
            data: {
              recipeId: recipe.id,
              ingredientId: ingredient.id,
              quantity: item.quantity,
              unit: sanitizeText(item.unit),
            },
          });
        }

        return tx.recipe.findUnique({
          where: { id: recipe.id },
          include: { ingredients: { include: { ingredient: true } } },
        });
      });

      await cacheDel("recipes:list:");
      res.status(201).json({ recipe: created });
    } catch (err) {
      next(err);
    }
  },
);

recipesRouter.delete("/:id", authenticate, requireRole("CHEF", "ADMIN"), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const existing = await prisma.recipe.findUnique({ where: { id } });
    if (!existing) return next(Errors.notFound("Recipe not found"));
    if (existing.authorId !== req.user!.sub && req.user!.role !== "ADMIN") {
      return next(Errors.forbidden("You can only delete your own recipes"));
    }
    await prisma.recipe.delete({ where: { id: existing.id } });
    await cacheDel("recipes:list:");
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
