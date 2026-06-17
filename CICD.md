# 🔁 CI/CD with GitHub Actions — Learn by Doing (Foodly)

This is your guided tour of **Continuous Integration / Continuous Delivery**
using **GitHub Actions**, wired into this app. Read it next to the two workflow
files:

- [.github/workflows/ci.yml](.github/workflows/ci.yml) — runs on every push/PR
- [.github/workflows/nightly.yml](.github/workflows/nightly.yml) — runs on a **cron** schedule

---

## 0. What is CI/CD?

- **CI (Continuous Integration):** every time you push code, an automated server
  checks it — installs deps, typechecks, builds, runs tests. Catches breakage
  *before* it reaches `main` or a teammate.
- **CD (Continuous Delivery/Deployment):** after CI passes, automatically ship
  the app (to a server, S3, Lambda, etc.). We're **not** doing cloud deploys yet
  (no AWS), so this repo focuses on **CI** plus a **scheduled** job. The deploy
  step is documented for later in [AWS_DEPLOYMENT.md](AWS_DEPLOYMENT.md).

**GitHub Actions** is GitHub's built-in automation. It watches your repo for
events (a push, a PR, a timer) and runs **workflows** you define as YAML files in
`.github/workflows/`.

---

## 1. The vocabulary (mapped to our files)

```
Workflow  = one .yml file in .github/workflows/         (e.g. ci.yml)
  Event   = what triggers it           → on: push / pull_request / schedule
  Job     = a unit that runs on a fresh VM ("runner")   → jobs.quality, jobs.integration
    Step  = one command or action inside a job          → "Run npm ci", "Checkout"
    Action= a reusable step published by someone         → actions/checkout@v4
  Runner  = the machine a job runs on                   → runs-on: ubuntu-latest
```

- **Jobs run in parallel by default**; `needs:` makes one wait for another (a
  pipeline). In `ci.yml`, `integration` has `needs: quality`, so it only runs if
  the build passed.
- Each job starts on a **clean VM** — nothing carries over unless you cache it or
  pass it as an **artifact**.

---

## 2. Our CI pipeline (`ci.yml`), step by step

**Triggers**
```yaml
on:
  push: { branches: [main] }   # commits landing on main
  pull_request:                # every PR (against any branch)
  workflow_dispatch: {}        # a manual "Run workflow" button
```

**`concurrency`** cancels an in-progress run when you push again to the same
branch — saves minutes and avoids racing runs.

**Job `quality`** — static safety net:
1. `actions/checkout@v4` — clones your repo onto the runner.
2. `actions/setup-node@v4` with `cache: npm` — installs Node and **caches**
   `~/.npm` keyed by `package-lock.json` (faster installs next time).
3. `npm ci` — a clean, **lockfile-exact** install (stricter than `npm install`;
   the right choice for CI).
4. `npm run typecheck` — `tsc --noEmit` for the server + `tsc -b` for the client.
5. `npm run build -w client` — the real production build.
6. `actions/upload-artifact@v4` — saves `client/dist` so you can download it from
   the run page.

**`strategy.matrix`** runs the job across a list (here just `20.x`). Add `22.x`
and the same steps run twice in parallel, on each Node version — how you test
compatibility.

**Job `integration`** — proves it actually *works*, not just compiles:
- **`services:`** starts a sidecar container — `amazon/dynamodb-local` on
  `localhost:8000`, exactly like your laptop. This is the key trick: a real
  database for the test, thrown away when the job ends.
- **`env:`** sets `DYNAMODB_ENDPOINT`, dummy AWS creds, and a `JWT_SECRET` for
  every step (and the server we start).
- Steps: `npm ci` → `npm run ddb:tables` (create the 7 tables) → start the API in
  the background and run `npm run test:smoke`.
- **The smoke test** ([server/scripts/smoke.ts](server/scripts/smoke.ts)) waits
  for `/api/health`, then drives a full CRUD journey over HTTP (register/login,
  favorites, reviews, recipes, orders + the status state machine, pantry,
  validation) and **exits non-zero on any failure** → the job turns red.

---

## 3. The scheduled / cron workflow (`nightly.yml`)

```yaml
on:
  schedule:
    - cron: "17 2 * * *"   # daily at 02:17 UTC
  workflow_dispatch: {}
```

Cron is 5 fields, **in UTC**: `minute hour day-of-month month day-of-week`.
- `17 2 * * *` → 02:17 every day.
- `*/15 * * * *` → every 15 minutes.
- `0 9 * * 1-5` → 09:00 UTC on weekdays.

Why schedule things? To catch problems unrelated to a code change:
- re-run the **smoke test** nightly (catches rot / flakiness / upstream drift),
- **ping TheMealDB** (our upstream API) so we notice if it goes down.

> Notes: scheduled workflows only run from the **default branch**, can be delayed
> a few minutes under load (pick an odd minute, not `:00`), and pause after ~60
> days of repo inactivity. Use the **Run workflow** button to test without
> waiting for the clock.

---

## 4. Concepts you can reach for next

| Concept | What it's for | How |
|---|---|---|
| **Secrets** | API keys, tokens — never in code | repo → Settings → Secrets → `${{ secrets.NAME }}` |
| **Environments** | gates/approvals for prod deploys | `environment: production` on a job |
| **Branch protection** | require CI green before merge | repo → Settings → Branches → require status checks |
| **Caching** | speed up installs/builds | `actions/setup-node` `cache: npm` (already on) |
| **Matrix** | test many versions/OSes | `strategy.matrix` (already shown) |
| **Status badge** | show build state in README | see §6 |
| **CD/deploy** | ship after CI passes | a `deploy` job `needs: [quality, integration]` (see AWS_DEPLOYMENT.md) |

---

## 5. Get it onto GitHub (so Actions can run)

This folder isn't a git repo yet. From the project root:

```bash
git init -b main
git add .
git commit -m "Foodly: app + DynamoDB + CI/CD workflows"

# create the GitHub repo and push (pick ONE):
# A) with the GitHub CLI:
gh repo create foodly --private --source=. --push
# B) or manually: create an empty repo on github.com, then:
git remote add origin git@github.com:<you>/foodly.git
git push -u origin main
```

Then open the repo's **Actions** tab — you'll see **CI** run on that first push.
Open a pull request and watch it run again on the PR. Trigger **Nightly Checks**
by hand via **Actions → Nightly Checks → Run workflow**.

> `.env` and `node_modules` are git-ignored (see `.gitignore`), so your local
> secrets and deps won't be committed — CI installs fresh with `npm ci`.

---

## 6. Add a status badge to the README

Once pushed (replace `<you>`):

```md
![CI](https://github.com/<you>/foodly/actions/workflows/ci.yml/badge.svg)
```

---

## 7. Run the same checks locally (before you push)

```bash
npm run typecheck            # server + client typecheck
npm run local:setup          # DynamoDB Local + tables (Docker)
npm run dev                  # start the app...
npm run test:smoke           # ...then, in another shell, run the smoke test
```

If those pass locally, CI will almost certainly be green — that's the whole point
of making CI run the **same commands** you run by hand.
