/**
 * AUTH ROUTES  (public — no token required)
 *   POST /api/auth/register
 *   POST /api/auth/login
 *   GET  /api/auth/me        (this one DOES require a token)
 *
 * Now backed by the DynamoDB `users` repository instead of SQLite.
 */
import { Router } from "express";
import { users } from "../data/users.js";
import { hashPassword, verifyPassword, signToken, requireAuth } from "../auth.js";
import { parse, ah } from "../util.js";
import { registerSchema, loginSchema } from "@shared/schemas";

export const authRouter = Router();

// Emails that should always be admins (comma-separated in the .env / Lambda env).
const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || "")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

// Shape a user record into the safe object we send to the client (NO password!).
function publicUser(u: { id: string; email: string; displayName: string; role: string }) {
  return { id: u.id, email: u.email, displayName: u.displayName, role: u.role };
}

authRouter.post(
  "/register",
  ah(async (req, res) => {
    const body = parse(registerSchema, req.body, res);
    if (!body) return;

    const exists = await users.getByEmail(body.email);
    if (exists) return res.status(409).json({ error: "That email is already registered" });

    // First user ever (or an ADMIN_EMAILS match) becomes the admin.
    const isAdmin = (await users.isEmpty()) || ADMIN_EMAILS.includes(body.email.toLowerCase());

    const user = await users.create({
      email: body.email,
      passwordHash: hashPassword(body.password),
      displayName: body.displayName,
      role: isAdmin ? "admin" : "user",
    });

    const token = signToken({ sub: user.id, email: user.email });
    res.status(201).json({ token, user: publicUser(user) });
  })
);

authRouter.post(
  "/login",
  ah(async (req, res) => {
    const body = parse(loginSchema, req.body, res);
    if (!body) return;

    const user = await users.getByEmail(body.email);
    // Same message whether email or password was wrong (don't leak which emails exist).
    if (!user || !verifyPassword(body.password, user.passwordHash)) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const token = signToken({ sub: user.id, email: user.email });
    res.json({ token, user: publicUser(user) });
  })
);

authRouter.get(
  "/me",
  requireAuth,
  ah(async (req, res) => {
    const user = await users.getById(req.user!.sub);
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json({ user: publicUser(user) });
  })
);
