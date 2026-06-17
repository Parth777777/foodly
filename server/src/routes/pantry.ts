/**
 * PANTRY + "What can I make?"  — PROTECTED CRUD feeding a DERIVED READ.
 *   GET    /api/pantry          read my pantry ingredients
 *   POST   /api/pantry          CREATE (add an ingredient)
 *   DELETE /api/pantry/:id      DELETE (remove an ingredient)   (:id = ingredient)
 *   GET    /api/pantry/match    derived: meals I can make, ranked by overlap
 *
 * The CRUD is on DynamoDB; "match" still fans out to TheMealDB per ingredient.
 */
import { Router } from "express";
import { pantry } from "../data/pantry.js";
import { requireAuth } from "../auth.js";
import { parse, ah } from "../util.js";
import { mealdb } from "../mealdb.js";
import { createPantryItemSchema } from "@shared/schemas";

export const pantryRouter = Router();
pantryRouter.use(requireAuth);

pantryRouter.get(
  "/",
  ah(async (req, res) => {
    res.json({ items: await pantry.listByUser(req.user!.sub) });
  })
);

pantryRouter.post(
  "/",
  ah(async (req, res) => {
    const body = parse(createPantryItemSchema, req.body, res);
    if (!body) return;
    const item = await pantry.create(req.user!.sub, body.ingredient.trim().toLowerCase());
    if (!item) return res.status(409).json({ error: "That ingredient is already in your pantry" });
    res.status(201).json({ item });
  })
);

pantryRouter.delete(
  "/:id",
  ah(async (req, res) => {
    const ok = await pantry.remove(req.user!.sub, req.params.id);
    if (!ok) return res.status(404).json({ error: "Pantry item not found" });
    res.status(204).end();
  })
);

pantryRouter.get(
  "/match",
  ah(async (req, res) => {
    const ingredients = await pantry.ingredients(req.user!.sub);
    if (ingredients.length === 0) return res.json({ matches: [], pantryCount: 0 });

    // Fan out: one TheMealDB call per ingredient, all at once.
    const lists = await Promise.all(
      ingredients.map((ing) => mealdb.byIngredient(ing).catch(() => []))
    );

    // Count how many of MY ingredients each meal appears under.
    const tally = new Map<string, { meal: any; hits: number }>();
    lists.forEach((meals) => {
      meals.forEach((m: any) => {
        const cur = tally.get(m.idMeal);
        if (cur) cur.hits += 1;
        else tally.set(m.idMeal, { meal: m, hits: 1 });
      });
    });

    const matches = [...tally.values()]
      .sort((a, b) => b.hits - a.hits)
      .slice(0, 24)
      .map(({ meal, hits }) => ({ ...meal, matchCount: hits }));

    res.json({ matches, pantryCount: ingredients.length });
  })
);
