/**
 * SMOKE TEST  (used by CI's integration job, and runnable locally)
 * ----------------------------------------------------------------
 * Boots NOTHING itself — it assumes the API is already running and pointed at a
 * DynamoDB (Local in CI, or your local one) with the tables created. It then
 * drives a full CRUD journey over HTTP and asserts the results, exiting with a
 * non-zero code if anything fails (which turns the CI job red).
 *
 *   Run locally:  npm run test:smoke         (API must be up on :4000)
 *   In CI:        same, after starting DynamoDB Local + the server.
 *
 * Override the target with SMOKE_BASE, e.g. SMOKE_BASE=http://localhost:4000.
 */
const BASE = process.env.SMOKE_BASE || "http://localhost:4000";

let passed = 0;
let failed = 0;

function check(cond: boolean, label: string) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(`  ✗ ${label}`);
  }
}

type Res = { status: number; data: any };
async function req(method: string, path: string, opts: { token?: string; body?: any } = {}): Promise<Res> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* 204 No Content etc. */
  }
  return { status: res.status, data };
}

// Wait until the API answers /api/health (server may still be starting).
async function waitForApi(tries = 30) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`API never became healthy at ${BASE}`);
}

async function main() {
  console.log(`\n🔎 Smoke testing ${BASE}\n`);
  await waitForApi();

  // --- health ---
  const health = await req("GET", "/api/health");
  check(health.status === 200 && health.data?.ok === true, "health endpoint OK");

  // --- auth ---
  const email = `smoke-${Date.now()}@foodly.test`;
  const reg = await req("POST", "/api/auth/register", {
    body: { email, password: "secret123", displayName: "Smoke Tester" },
  });
  check(reg.status === 201 && !!reg.data?.token, "register returns a JWT");
  const token = reg.data?.token as string;

  const me = await req("GET", "/api/auth/me", { token });
  check(me.status === 200 && me.data?.user?.email === email, "GET /me returns the user");

  const noAuth = await req("GET", "/api/favorites");
  check(noAuth.status === 401, "protected route rejects missing token (401)");

  // --- favorites: create / read / update / delete ---
  const favCreate = await req("POST", "/api/favorites", {
    token,
    body: { mealId: "52772", mealName: "Teriyaki Chicken", mealThumb: "" },
  });
  check(favCreate.status === 201 && favCreate.data?.favorite?.meal_id === "52772", "favorite created");

  const favList = await req("GET", "/api/favorites", { token });
  check(favList.status === 200 && favList.data?.favorites?.length === 1, "favorite listed");

  const favNote = await req("PATCH", "/api/favorites/52772", { token, body: { note: "yum" } });
  check(favNote.data?.favorite?.note === "yum", "favorite note updated");

  const favDel = await req("DELETE", "/api/favorites/52772", { token });
  check(favDel.status === 204, "favorite deleted");

  // --- reviews + aggregate ---
  const rev = await req("POST", "/api/reviews", {
    token,
    body: { mealId: "52772", rating: 5, comment: "great" },
  });
  check(rev.status === 201 && rev.data?.review?.rating === 5, "review created");

  const summary = await req("GET", "/api/meals/reviews/summary?ids=52772", { token });
  check(summary.data?.summary?.["52772"]?.avg === 5, "review summary aggregates rating");

  // --- custom recipe + detail merge ---
  const recipe = await req("POST", "/api/recipes", {
    token,
    body: { name: "Smoke Dish", instructions: "cook", ingredients: [{ name: "Rice", measure: "1c" }] },
  });
  const idMeal = recipe.data?.recipe?.idMeal as string;
  check(recipe.status === 201 && idMeal?.startsWith("custom-"), "custom recipe created");

  const detail = await req("GET", `/api/meals/${idMeal}`);
  check(detail.data?.meal?.strMeal === "Smoke Dish", "custom recipe visible via /meals/:id");

  // --- orders + status state machine ---
  const order = await req("POST", "/api/orders", {
    token,
    body: { items: [{ mealId: "52772", mealName: "Teriyaki", qty: 2, price: 9.99 }] },
  });
  const orderId = order.data?.order?.id as string;
  check(order.status === 201 && order.data?.order?.total === 19.98, "order created with correct total");

  const advance = await req("PATCH", `/api/orders/${orderId}`, { token, body: { status: "preparing" } });
  check(advance.data?.order?.status === "preparing", "order advanced to preparing");

  const illegal = await req("PATCH", `/api/orders/${orderId}`, { token, body: { status: "pending" } });
  check(illegal.status === 400, "illegal status transition rejected (400)");

  // --- pantry ---
  const pantry = await req("POST", "/api/pantry", { token, body: { ingredient: "chicken" } });
  check(pantry.status === 201 && pantry.data?.item?.ingredient === "chicken", "pantry item added");

  // --- validation boundary ---
  const bad = await req("POST", "/api/reviews", { token, body: { mealId: "52772", rating: 99 } });
  check(bad.status === 400, "server rejects invalid input (400)");

  console.log(`\n${failed === 0 ? "✅" : "❌"} ${passed} passed, ${failed} failed\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("Smoke test crashed:", e);
  process.exit(1);
});
