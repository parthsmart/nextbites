import express, { Router } from "express";
import Stripe from "stripe";
import { z } from "zod";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { authenticate } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { Errors } from "../utils/errors.js";

const stripe = new Stripe(env.STRIPE_SECRET_KEY);
export const ordersRouter = Router();

const checkoutSchema = z.object({
  items: z
    .array(
      z.object({
        recipeId: z.string().min(1),
        quantity: z.number().int().min(1).max(20),
      }),
    )
    .min(1),
});

ordersRouter.post("/checkout", authenticate, validateBody(checkoutSchema), async (req, res, next) => {
  try {
    const { items } = req.body as z.infer<typeof checkoutSchema>;

    const order = await prisma.$transaction(async (tx) => {
      const recipes = await tx.recipe.findMany({
        where: { id: { in: items.map((i) => i.recipeId) } },
      });
      if (recipes.length !== items.length) {
        throw Errors.badRequest("One or more recipes do not exist");
      }

      const byId = new Map(recipes.map((r) => [r.id, r]));
      const lineItems = items.map((item) => {
        const recipe = byId.get(item.recipeId)!;
        return {
          recipeId: recipe.id,
          title: recipe.title,
          quantity: item.quantity,
          priceCents: recipe.priceCents,
        };
      });

      const totalCents = lineItems.reduce((sum, li) => sum + li.priceCents * li.quantity, 0);

      const createdOrder = await tx.order.create({
        data: {
          userId: req.user!.sub,
          totalCents,
          status: "PENDING",
          items: {
            create: lineItems.map((li) => ({
              recipeId: li.recipeId,
              quantity: li.quantity,
              priceCents: li.priceCents,
            })),
          },
        },
        include: { items: true },
      });

      return { createdOrder, lineItems };
    });

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: order.lineItems.map((li) => ({
        quantity: li.quantity,
        price_data: {
          currency: "usd",
          unit_amount: Math.max(li.priceCents, 50),
          product_data: { name: li.title },
        },
      })),
      metadata: { orderId: order.createdOrder.id },
      success_url: `${env.CORS_ORIGIN}/orders/success?orderId=${order.createdOrder.id}`,
      cancel_url: `${env.CORS_ORIGIN}/orders/cancel`,
    });

    await prisma.order.update({
      where: { id: order.createdOrder.id },
      data: { stripeSessionId: session.id },
    });

    res.status(201).json({ orderId: order.createdOrder.id, checkoutUrl: session.url });
  } catch (err) {
    next(err);
  }
});

ordersRouter.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  async (req, res, next) => {
    try {
      const signature = req.headers["stripe-signature"];
      if (!signature || typeof signature !== "string") {
        return next(Errors.badRequest("Missing Stripe signature"));
      }
      const event = stripe.webhooks.constructEvent(req.body, signature, env.STRIPE_WEBHOOK_SECRET);
      if (event.type === "checkout.session.completed") {
        const session = event.data.object as Stripe.Checkout.Session;
        const orderId = session.metadata?.orderId;
        if (orderId) {
          await prisma.order.update({ where: { id: orderId }, data: { status: "PAID" } });
        }
      }
      res.status(200).json({ received: true });
    } catch (err) {
      next(Errors.badRequest(`Webhook verification failed: ${(err as Error).message}`));
    }
  },
);
