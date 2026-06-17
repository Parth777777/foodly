# 📚 LEARN.md — Web Development, Explained Through Foodly

This is your guided tour. Read it with the code open. Every concept points at a
real file you can inspect and tweak. By the end you'll be able to explain how a
modern web app actually works — from a button click to a database row and back.

---

## 0. The mental model: client, server, database

```
┌──────────────┐   HTTP request    ┌───────────────┐   SQL    ┌──────────────┐
│   BROWSER     │ ───────────────▶ │  EXPRESS API   │ ──────▶ │   SQLite DB   │
│ (React app)   │ ◀─────────────── │  (our server)  │ ◀────── │  foodly.db    │
└──────────────┘   JSON response   └───────────────┘  rows    └──────────────┘
        │                                  │
        │                                  │  also calls (read-only)
        │                                  ▼
        │                          ┌───────────────┐
        └─────────────────────────▶│   TheMealDB    │  (external recipe API)
            (never directly)        └───────────────┘
```

- The **browser** runs the React UI. It can't touch the database directly — it
  only knows how to make HTTP requests.
- The **server** is the gatekeeper. It checks *who you are* (JWT), decides *what
  you're allowed to do*, runs SQL, and returns JSON.
- The **database** durably stores data as rows in tables.

There are **two dataflows** in Foodly, and recognizing the difference is half the
lesson:

1. **External read flow** — meal data we *read* from TheMealDB (via our server).
2. **Owned CRUD flow** — data *you* create in our own database.

---

## 1. CRUD and REST

**CRUD** = the four things you do with data:

| Verb | HTTP method | Example in Foodly |
|---|---|---|
| **C**reate | `POST` | save a favorite, post a review, add a recipe |
| **R**ead | `GET` | list favorites, fetch a meal |
| **U**pdate | `PATCH`/`PUT` | edit a note, change order status |
| **D**elete | `DELETE` | remove a favorite, delete a recipe |

A **REST API** maps these methods onto **resource URLs**. Look at
`server/src/routes/favorites.ts`:

```
GET    /api/favorites        → read all my favorites
POST   /api/favorites        → create one
PATCH  /api/favorites/:id    → update one
DELETE /api/favorites/:id    → delete one
```

Same shape repeats for reviews, recipes, orders, pantry. Once you learn one, you
know them all — that consistency is *why* REST is popular.

---

## 2. The request lifecycle (what happens on every call)

Open `server/src/index.ts` and read top to bottom:

```
request → cors() → express.json() → matching router → your handler
        → (on error) central error handler → JSON response
```

- `cors()` — lets the browser on port 5173 talk to the API on 4000.
- `express.json()` — parses the JSON body into `req.body`.
- routers — `app.use("/api/favorites", favoritesRouter)` mounts a group of routes
  under a URL prefix.
- error handler — any thrown/`next(err)` ends here, so we always return clean JSON.

**Middleware** is just "a function that runs before your handler." `requireAuth`
(in `auth.ts`) is the most important one — see §4.

---

## 3. The database layer

`server/src/db.ts` opens a single SQLite file and runs **migrations** (the SQL
that creates tables). Key ideas to notice:

- **Primary key** `id INTEGER PRIMARY KEY AUTOINCREMENT` — a unique row number.
- **Foreign key** `user_id REFERENCES users(id) ON DELETE CASCADE` — links a row
  to its owner; deleting the user deletes their rows automatically.
- **UNIQUE constraints** — e.g. `UNIQUE(user_id, meal_id)` on `reviews` enforces
  "one review per user per meal" at the database level (not just in code).
- **Relationships** — `orders` (one) has many `order_items` (many). That's a
  **one-to-many** relationship.

We use `better-sqlite3`, which is **synchronous**: `db.prepare(sql).get()/all()/run()`
return immediately. `?` placeholders are **parameterized queries** — they prevent
**SQL injection** (never build SQL by string-concatenating user input).

> 💡 Open `server/foodly.db` in a SQLite viewer and watch rows appear as you use
> the app. Seeing the data change is the fastest way to "get" it.

---

## 4. Authentication with JWT (the login system)

Files: `server/src/auth.ts`, `server/src/routes/auth.ts`,
`client/src/auth/AuthContext.tsx`.

**Passwords are never stored as text.** On register we run `bcrypt.hashSync` and
store the *hash*. bcrypt is one-way: you can verify a guess against it, but you
can't reverse it back to the password.

**A JWT proves identity without server-side sessions.** It looks like
`header.payload.signature`:
- The **payload** is just base64 — anyone can read it (so never put secrets in it).
  Ours holds `{ sub: <userId>, email }`.
- The **signature** is made with our `JWT_SECRET`. Without the secret you can't
  forge a valid token. Change the secret → all tokens become invalid.

**The full flow:**

```
LOGIN
  browser  POST /api/auth/login {email, password}
  server   look up user → bcrypt.compare → if ok, jwt.sign({sub,email}) → return token
  browser  store token in localStorage   (client/src/lib/api.ts → tokenStore)

EVERY LATER REQUEST
  browser  axios request interceptor adds header:  Authorization: Bearer <token>
  server   requireAuth middleware → jwt.verify → sets req.user → handler runs
           (no/expired token → 401 → client interceptor logs you out)
```

Trace it in code:
- Token attached automatically: `client/src/lib/api.ts` (request interceptor).
- 401 handling/logout: same file (response interceptor).
- Guard on the server: `requireAuth` in `server/src/auth.ts`.
- Guard on the client (UX only): `client/src/components/ProtectedRoute.tsx`.

> ⚠️ The client guard is just for nice UX. **Security is enforced on the server.**
> Anyone can call your API with `curl` — so the server must always re-check.

---

## 5. Authentication vs Authorization

- **Authentication** = "who are you?" → the JWT.
- **Authorization** = "are you allowed to touch *this* row?" → every protected
  query is scoped with `WHERE user_id = ?` using `req.user.sub`.

See it in `favorites.ts`:

```ts
db.prepare("UPDATE favorites SET note = ? WHERE id = ? AND user_id = ?")
  .run(body.note, req.params.id, req.user!.sub);
```

The `AND user_id = ?` means you can update *only your own* favorite. Try logging
in as a second user — you can't see or edit the first user's data. That's
authorization.

---

## 6. Validation on BOTH sides (and why)

One schema, two checkpoints. `shared/schemas.ts` defines each shape once with Zod:

- **Client** validates before sending (instant feedback) — e.g.
  `loginSchema.safeParse(...)` in `client/src/pages/LoginPage.tsx`.
- **Server** validates after receiving (the real trust boundary) — the `parse()`
  helper in `server/src/util.ts`, used by every route.

Why twice? The client check is a courtesy to the user. The server check is
**security** — input from the network can never be trusted.

`z.infer<typeof schema>` also gives us TypeScript types for free, so the same
definition powers runtime checks *and* compile-time autocomplete.

---

## 7. Dataflow on the frontend with React Query

Files: `client/src/main.tsx`, and every page/hook.

**Reads** use `useQuery`, keyed by a `queryKey`:

```ts
useQuery({ queryKey: ["favorites"], queryFn: () => api.get("/favorites") })
```

React Query **caches** by that key, dedupes requests, and refetches when needed.
Switching categories on the Home page is instant the second time because the
result is cached. Open the **React Query Devtools** (bottom of the screen) and
watch the cache while you click.

**Writes** use `useMutation`. After a successful write we usually
`invalidateQueries(["favorites"])`, which tells React Query "that cached data is
stale — refetch it," so the UI updates automatically.

### Optimistic updates (the snappy heart button)
`client/src/hooks/useFavorites.ts` → the `toggle` mutation:

```
onMutate:  update the cached list IMMEDIATELY (heart fills instantly)
           and snapshot the old list
onError:   roll back to the snapshot (the server rejected it)
onSettled: refetch to be 100% in sync with the server
```

This is why the UI feels instant even though there's a real network round-trip.

---

## 8. Local UI state vs persisted server state

Not everything belongs in the database. The **cart** lives only in the browser
(`client/src/cart/CartContext.tsx`, mirrored to `localStorage`). Nothing is saved
server-side until you **Checkout**, which `POST`s the cart to `/api/orders` and
creates real `orders` + `order_items` rows. Recognizing what should be transient
vs durable is an important design instinct.

---

## 9. Relationships + transactions (orders)

`server/src/routes/orders.ts` shows two new ideas:

- **One-to-many**: one `order` has many `order_items`. We insert the order, then
  loop to insert each item.
- **Transaction**: `db.transaction(() => { ... })` makes all those inserts
  **all-or-nothing** — if any fails, none are saved (no half-written order).

It also enforces a **state machine**: an order can go
`pending → preparing → delivered`, or be `cancelled` before delivery. Illegal
jumps (e.g. `delivered → pending`) are rejected with a 400. The frontend
(`OrdersPage.tsx`) only shows the buttons that match the current legal moves.

---

## 10. Layering owned data on read-only data (reviews & ratings)

TheMealDB meals have no reviews. We attach **our** reviews to any meal by its
`meal_id` (`reviews` table). The Home grid then asks
`GET /api/meals/reviews/summary?ids=...` for average ratings and shows stars.
This is a common real-world pattern: enrich third-party data with your own.

---

## 11. Merging external + your data (custom recipes)

Your custom recipes (`custom_recipes` table) are surfaced with ids like
`custom-12`, so they can live in the **same lists and detail pages** as TheMealDB
meals. See `recipeRowToMeal` in `server/src/routes/meals.ts` and the `isMine`
badge handling in `MealCard.tsx`. Editing/deleting is ownership-checked, exactly
like §5.

---

## 12. Suggested learning path (do these in order)

1. **Read a request end-to-end.** Open DevTools → Network. Save a favorite and
   watch the `POST /api/favorites`. Then find that row in `foodly.db`.
2. **Break auth on purpose.** In DevTools → Application → Local Storage, delete
   `foodly_token` and refresh. Watch the client bounce you to `/login`.
3. **Add a field.** Add `prep_time` to recipes: schema (`shared/schemas.ts`) →
   migration (`db.ts`) → route (`recipes.ts`) → form + display
   (`RecipesPage.tsx`). This single exercise touches every layer.
4. **Add a whole resource.** Copy the favorites feature to build a "Meal Plan"
   (pick meals for days of the week). Same 4 endpoints, same patterns.
5. **Turn off optimistic updates.** Remove `onMutate` from `useFavorites` and
   feel the difference in the heart button.

---

## 13. Glossary

- **API** — a set of URLs your app calls to get/change data.
- **Endpoint** — one URL + method (e.g. `POST /api/orders`).
- **Middleware** — a function that runs before your route handler.
- **JWT** — a signed token that proves who you are.
- **bcrypt** — a slow, one-way password hashing function.
- **Migration** — SQL that sets up/changes your database tables.
- **ORM-less / raw SQL** — here we write SQL directly (no ORM) so you see exactly
  what runs.
- **Optimistic update** — update the UI before the server confirms, roll back on
  failure.
- **CORS** — browser rule that controls cross-origin requests.
- **Proxy** — our server calling another API on the browser's behalf.

Happy cooking — and happy debugging. 🍳
