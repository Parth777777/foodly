/**
 * CUSTOM RECIPES  — PROTECTED CRUD, now on DynamoDB.
 *   GET    /api/recipes        read MY recipes
 *   POST   /api/recipes        CREATE a recipe
 *   PATCH  /api/recipes/:id    UPDATE a recipe   (ownership-checked)
 *   DELETE /api/recipes/:id    DELETE a recipe   (ownership-checked)
 *
 * Recipes are surfaced with id "custom-<id>" so they sit alongside TheMealDB
 * meals in the same lists/detail pages (see routes/meals.ts).
 */
import { Router } from "express";
import { recipes, type RecipeRecord } from "../data/recipes.js";
import { users } from "../data/users.js";
import { requireAuth } from "../auth.js";
import { parse, ah } from "../util.js";
import { priceForMeal } from "../mealdb.js";
import { createRecipeSchema, updateRecipeSchema } from "@shared/schemas";

export const recipesRouter = Router();
recipesRouter.use(requireAuth);

// Present a recipe record the way the rest of the app expects a "meal" to look.
function toMeal(r: RecipeRecord) {
  return {
    id: r.id,
    idMeal: `custom-${r.id}`,
    strMeal: r.name,
    strCategory: r.category,
    strArea: r.area,
    strInstructions: r.instructions,
    strMealThumb: r.imageUrl,
    ingredients: r.ingredients,
    price: priceForMeal(`custom-${r.id}`),
    isCustom: true,
    isMine: true,
  };
}

recipesRouter.get(
  "/",
  ah(async (req, res) => {
    const rows = await recipes.listByUser(req.user!.sub);
    res.json({ recipes: rows.map(toMeal) });
  })
);

recipesRouter.post(
  "/",
  ah(async (req, res) => {
    const body = parse(createRecipeSchema, req.body, res);
    if (!body) return;
    const me = await users.getById(req.user!.sub);
    const rec = await recipes.create(
      req.user!.sub,
      { name: me?.displayName || "Unknown", email: me?.email || "" },
      body
    );
    res.status(201).json({ recipe: toMeal(rec) });
  })
);

recipesRouter.patch(
  "/:id",
  ah(async (req, res) => {
    const body = parse(updateRecipeSchema, req.body, res);
    if (!body) return;
    const existing = await recipes.getById(req.params.id);
    if (!existing || existing.userId !== req.user!.sub) {
      return res.status(404).json({ error: "Recipe not found" });
    }
    const rec = await recipes.update(existing, body);
    res.json({ recipe: toMeal(rec) });
  })
);

recipesRouter.delete(
  "/:id",
  ah(async (req, res) => {
    const existing = await recipes.getById(req.params.id);
    if (!existing || existing.userId !== req.user!.sub) {
      return res.status(404).json({ error: "Recipe not found" });
    }
    await recipes.remove(req.params.id);
    res.status(204).end();
  })
);
