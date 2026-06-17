/**
 * THE EXPRESS APP (shared by the local server AND the Lambda handler)
 * ------------------------------------------------------------------
 * We build and export the `app` here WITHOUT calling `app.listen()`. That lets:
 *   - index.ts  → import this app and listen on a port (local dev)
 *   - lambda.ts → wrap this app with serverless-express (AWS)
 * Same routes, same middleware, two runtimes.
 */
import "dotenv/config";
import express from "express";
import cors from "cors";

import { authRouter } from "./routes/auth.js";
import { mealsRouter } from "./routes/meals.js";
import { favoritesRouter } from "./routes/favorites.js";
import { reviewsRouter } from "./routes/reviews.js";
import { recipesRouter } from "./routes/recipes.js";
import { ordersRouter } from "./routes/orders.js";
import { pantryRouter } from "./routes/pantry.js";
import { adminRouter } from "./routes/admin.js";

export const app = express();

app.use(cors());
app.use(express.json());

app.get("/api/health", (_req, res) => res.json({ ok: true, service: "foodly-api" }));

app.use("/api/auth", authRouter);
app.use("/api/meals", mealsRouter);
app.use("/api/favorites", favoritesRouter);
app.use("/api/reviews", reviewsRouter);
app.use("/api/recipes", recipesRouter);
app.use("/api/orders", ordersRouter);
app.use("/api/pantry", pantryRouter);
app.use("/api/admin", adminRouter);

app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("[error]", err?.message || err);
  res.status(500).json({ error: "Something went wrong on the server" });
});
