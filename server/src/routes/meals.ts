/**
 * MEAL ROUTES  (public read — proxy TheMealDB and enrich with our data)
 *   GET /api/meals/categories
 *   GET /api/meals/random
 *   GET /api/meals/search?q=...
 *   GET /api/meals/category/:cat
 *   GET /api/meals/:id
 *   GET /api/meals/reviews/summary?ids=1,2,3
 *
 * Enrichment now comes from DynamoDB: review summaries (reviews repo), custom
 * recipes (recipes repo), and admin overrides merged on top (overrides repo).
 */
import { Router } from "express";
import { mealdb, priceForMeal } from "../mealdb.js";
import { reviews } from "../data/reviews.js";
import { recipes } from "../data/recipes.js";
import { overridesRepo, applyFull, applyCard } from "../data/overrides.js";
import { ah } from "../util.js";

export const mealsRouter = Router();

// A custom recipe record presented in the same shape as a TheMealDB meal.
function recipeToMeal(r: any) {
  return {
    idMeal: `custom-${r.id}`,
    strMeal: r.name,
    strCategory: r.category,
    strArea: r.area,
    strInstructions: r.instructions,
    strMealThumb: r.imageUrl,
    strYoutube: "",
    ingredients: r.ingredients || [],
    price: priceForMeal(`custom-${r.id}`),
    isCustom: true,
  };
}

mealsRouter.get(
  "/categories",
  ah(async (_req, res) => res.json({ categories: await mealdb.categories() }))
);

mealsRouter.get("/random", ah(async (_req, res) => res.json({ meal: await mealdb.random() })));

mealsRouter.get(
  "/search",
  ah(async (req, res) => {
    const meals = await mealdb.search(String(req.query.q || ""));
    const ov = await overridesRepo.getMany(meals.map((m: any) => m.idMeal));
    res.json({ meals: meals.map((m: any) => applyFull(m, ov.get(m.idMeal))) });
  })
);

mealsRouter.get(
  "/category/:cat",
  ah(async (req, res) => {
    const meals = await mealdb.byCategory(req.params.cat);
    const ov = await overridesRepo.getMany(meals.map((m: any) => m.idMeal));
    res.json({ meals: meals.map((m: any) => applyCard(m, ov.get(m.idMeal))) });
  })
);

// Average rating + count for many meals at once (for the grid's star badges).
mealsRouter.get(
  "/reviews/summary",
  ah(async (req, res) => {
    const ids = String(req.query.ids || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const entries = await Promise.all(ids.map(async (id) => [id, await reviews.summary(id)] as const));
    res.json({ summary: Object.fromEntries(entries) });
  })
);

// Single meal detail. "custom-NN" → one of OUR recipes; otherwise a TheMealDB id
// (with any admin override merged on top). Either way we attach a review summary.
mealsRouter.get(
  "/:id",
  ah(async (req, res) => {
    const id = req.params.id;
    let meal: any = null;

    if (id.startsWith("custom-")) {
      const rec = await recipes.getById(id.replace("custom-", ""));
      meal = rec ? recipeToMeal(rec) : null;
    } else {
      meal = await mealdb.lookup(id);
      if (meal) meal = applyFull(meal, await overridesRepo.get(id));
    }

    if (!meal) return res.status(404).json({ error: "Meal not found" });
    res.json({ meal, reviews: await reviews.summary(id) });
  })
);
