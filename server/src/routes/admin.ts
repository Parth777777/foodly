/**
 * ADMIN ROUTES  (require a valid token AND the 'admin' role) — now on DynamoDB.
 *   GET    /api/admin/stats              dashboard counts
 *   GET    /api/admin/users              list all users (+ per-user counts)
 *   GET    /api/admin/recipes            list EVERY custom recipe
 *   POST   /api/admin/recipes            create a recipe (owned by the admin)
 *   PATCH  /api/admin/recipes/:id        edit ANY recipe
 *   DELETE /api/admin/recipes/:id        delete ANY recipe
 *   GET    /api/admin/meals/overrides    which TheMealDB meals are edited
 *   PATCH  /api/admin/meals/:mealId      upsert an override for an existing meal
 *   DELETE /api/admin/meals/:mealId      revert an existing meal to the original
 *
 * No ownership scoping here — an admin manages everyone's data. The gate is the
 * `requireAdmin` middleware (which re-reads the role from DynamoDB each request).
 */
import { Router } from "express";
import { users } from "../data/users.js";
import { recipes, type RecipeRecord } from "../data/recipes.js";
import { orders } from "../data/orders.js";
import { reviews } from "../data/reviews.js";
import { overridesRepo } from "../data/overrides.js";
import { requireAuth, requireAdmin } from "../auth.js";
import { parse, ah } from "../util.js";
import { priceForMeal } from "../mealdb.js";
import { createRecipeSchema, updateRecipeSchema } from "@shared/schemas";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);

function toAdminRecipe(r: RecipeRecord) {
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
    createdAt: r.createdAt,
    owner: { id: r.userId, displayName: r.ownerName, email: r.ownerEmail },
  };
}

adminRouter.get(
  "/stats",
  ah(async (_req, res) => {
    const [u, rec, ord, rev] = await Promise.all([
      users.count(),
      recipes.count(),
      orders.count(),
      reviews.count(),
    ]);
    res.json({ stats: { users: u, recipes: rec, orders: ord, reviews: rev } });
  })
);

adminRouter.get(
  "/users",
  ah(async (_req, res) => {
    const all = await users.listAll();
    const withCounts = await Promise.all(
      all.map(async (u) => ({
        id: u.id,
        email: u.email,
        displayName: u.displayName,
        role: u.role,
        createdAt: u.createdAt,
        recipeCount: (await recipes.listByUser(u.id)).length,
        orderCount: await orders.countByUser(u.id),
      }))
    );
    // Newest first.
    withCounts.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    res.json({ users: withCounts });
  })
);

adminRouter.get(
  "/recipes",
  ah(async (_req, res) => {
    const rows = await recipes.listAll();
    res.json({ recipes: rows.map(toAdminRecipe) });
  })
);

adminRouter.post(
  "/recipes",
  ah(async (req, res) => {
    const body = parse(createRecipeSchema, req.body, res);
    if (!body) return;
    const me = await users.getById(req.user!.sub);
    const rec = await recipes.create(
      req.user!.sub,
      { name: me?.displayName || "Admin", email: me?.email || "" },
      body
    );
    res.status(201).json({ recipe: toAdminRecipe(rec) });
  })
);

adminRouter.patch(
  "/recipes/:id",
  ah(async (req, res) => {
    const body = parse(updateRecipeSchema, req.body, res);
    if (!body) return;
    const existing = await recipes.getById(req.params.id);
    if (!existing) return res.status(404).json({ error: "Recipe not found" });
    const rec = await recipes.update(existing, body); // no ownership check — admin
    res.json({ recipe: toAdminRecipe(rec) });
  })
);

adminRouter.delete(
  "/recipes/:id",
  ah(async (req, res) => {
    const existing = await recipes.getById(req.params.id);
    if (!existing) return res.status(404).json({ error: "Recipe not found" });
    await recipes.remove(req.params.id);
    res.status(204).end();
  })
);

/* ----- EXISTING (TheMealDB) MEALS — edited via overrides ----- */

adminRouter.get(
  "/meals/overrides",
  ah(async (_req, res) => res.json({ overriddenIds: await overridesRepo.allIds() }))
);

adminRouter.patch(
  "/meals/:mealId",
  ah(async (req, res) => {
    const mealId = req.params.mealId;
    if (mealId.startsWith("custom-")) {
      return res.status(400).json({ error: "Use /admin/recipes for custom recipes" });
    }
    const body = parse(updateRecipeSchema, req.body, res);
    if (!body) return;
    await overridesRepo.upsert(mealId, {
      name: body.name,
      category: body.category || "Misc",
      area: body.area || "Unknown",
      instructions: body.instructions,
      imageUrl: body.imageUrl || "",
      ingredients: body.ingredients,
      updatedBy: req.user!.sub,
    });
    res.json({ ok: true, mealId });
  })
);

adminRouter.delete(
  "/meals/:mealId",
  ah(async (req, res) => {
    const ok = await overridesRepo.remove(req.params.mealId);
    if (!ok) return res.status(404).json({ error: "No override to revert" });
    res.status(204).end();
  })
);
