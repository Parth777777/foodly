/**
 * REVIEWS & RATINGS  — PROTECTED CRUD, now on DynamoDB.
 *   GET    /api/reviews?mealId=...   read reviews for a meal (+ which one is mine)
 *   POST   /api/reviews              CREATE my review
 *   PATCH  /api/reviews/:id          UPDATE my review   (:id = "mealId#userId")
 *   DELETE /api/reviews/:id          DELETE my review   (:id = "mealId#userId")
 *
 * One review per user per meal is enforced by the table key (PK mealId, SK userId).
 */
import { Router } from "express";
import { reviews } from "../data/reviews.js";
import { users } from "../data/users.js";
import { requireAuth } from "../auth.js";
import { parse, ah } from "../util.js";
import { createReviewSchema, updateReviewSchema } from "@shared/schemas";

export const reviewsRouter = Router();
reviewsRouter.use(requireAuth);

// The composite review id "mealId#userId" is what the client sends back for
// PATCH/DELETE. We split it and verify the userId matches the caller (ownership).
function ownOrNull(id: string, callerId: string): { mealId: string } | null {
  const idx = id.lastIndexOf("#");
  if (idx === -1) return null;
  const mealId = id.slice(0, idx);
  const userId = id.slice(idx + 1);
  if (userId !== callerId) return null; // not your review
  return { mealId };
}

reviewsRouter.get(
  "/",
  ah(async (req, res) => {
    const mealId = String(req.query.mealId || "");
    if (!mealId) return res.status(400).json({ error: "mealId query param required" });
    res.json({ reviews: await reviews.listByMeal(mealId), myUserId: req.user!.sub });
  })
);

reviewsRouter.post(
  "/",
  ah(async (req, res) => {
    const body = parse(createReviewSchema, req.body, res);
    if (!body) return;

    const existing = await reviews.getByUserMeal(body.mealId, req.user!.sub);
    if (existing) {
      return res.status(409).json({ error: "You already reviewed this meal — edit it instead." });
    }

    // Denormalize the author's name onto the review (avoids a join on read).
    const me = await users.getById(req.user!.sub);
    const review = await reviews.create(req.user!.sub, me?.displayName || "Someone", body);
    res.status(201).json({ review });
  })
);

reviewsRouter.patch(
  "/:id",
  ah(async (req, res) => {
    const body = parse(updateReviewSchema, req.body, res);
    if (!body) return;
    const owned = ownOrNull(req.params.id, req.user!.sub);
    if (!owned) return res.status(404).json({ error: "Review not found" });

    const review = await reviews.update(owned.mealId, req.user!.sub, body);
    if (!review) return res.status(404).json({ error: "Review not found" });
    res.json({ review });
  })
);

reviewsRouter.delete(
  "/:id",
  ah(async (req, res) => {
    const owned = ownOrNull(req.params.id, req.user!.sub);
    if (!owned) return res.status(404).json({ error: "Review not found" });
    const ok = await reviews.remove(owned.mealId, req.user!.sub);
    if (!ok) return res.status(404).json({ error: "Review not found" });
    res.status(204).end();
  })
);
