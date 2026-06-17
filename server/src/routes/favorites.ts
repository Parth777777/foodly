/**
 * FAVORITES (the "Cookbook")  — PROTECTED CRUD, now on DynamoDB.
 *   GET    /api/favorites          read all of MY favorites
 *   POST   /api/favorites          CREATE a favorite
 *   PATCH  /api/favorites/:id      UPDATE the personal note   (:id is the mealId)
 *   DELETE /api/favorites/:id      DELETE a favorite          (:id is the mealId)
 *
 * Authorization comes from the table key: everything is partitioned by the
 * logged-in user's id (req.user.sub), so you can only ever touch your own rows.
 */
import { Router } from "express";
import { favorites } from "../data/favorites.js";
import { requireAuth } from "../auth.js";
import { parse, ah } from "../util.js";
import { createFavoriteSchema, updateFavoriteSchema } from "@shared/schemas";

export const favoritesRouter = Router();
favoritesRouter.use(requireAuth);

favoritesRouter.get(
  "/",
  ah(async (req, res) => {
    res.json({ favorites: await favorites.listByUser(req.user!.sub) });
  })
);

favoritesRouter.post(
  "/",
  ah(async (req, res) => {
    const body = parse(createFavoriteSchema, req.body, res);
    if (!body) return;

    // Favoriting twice is harmless — return the existing one.
    const existing = await favorites.getByUserMeal(req.user!.sub, body.mealId);
    if (existing) return res.status(200).json({ favorite: existing });

    const favorite = await favorites.create(req.user!.sub, body);
    res.status(201).json({ favorite });
  })
);

favoritesRouter.patch(
  "/:id",
  ah(async (req, res) => {
    const body = parse(updateFavoriteSchema, req.body, res);
    if (!body) return;
    const favorite = await favorites.updateNote(req.user!.sub, req.params.id, body.note);
    if (!favorite) return res.status(404).json({ error: "Favorite not found" });
    res.json({ favorite });
  })
);

favoritesRouter.delete(
  "/:id",
  ah(async (req, res) => {
    const ok = await favorites.remove(req.user!.sub, req.params.id);
    if (!ok) return res.status(404).json({ error: "Favorite not found" });
    res.status(204).end();
  })
);
