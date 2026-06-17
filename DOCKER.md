# 🐳 Running Foodly with Docker — a Hands-On Walkthrough

This guide teaches Docker using Foodly itself. Read it top-to-bottom with the
`Dockerfile`s and `compose.yaml` open.

---

## The 60-second mental model

- **Image** = a frozen snapshot of a filesystem + a start command. Like a *class*.
- **Container** = a running instance of an image. Like an *object*. It's
  **disposable** — delete it and anything written inside is gone.
- **Volume** = storage that lives *outside* a container, so data (our SQLite DB)
  **survives** restarts.
- **Network** = a private LAN Compose creates so containers find each other **by
  name** (our Nginx talks to `http://api:4000`).
- **Compose** = one file (`compose.yaml`) that runs several containers together.

```
                 docker compose up
   ┌─────────────────────────────────────────────┐
   │  private docker network                       │
host:8080 ─► [ web : Nginx ] ──/api/*──► [ api : Express ] ─► [ volume: db-data ]
   └─────────────────────────────────────────────┘
```

---

## Run it

```bash
# from the project root
docker compose up --build
```

- First run builds both images (downloads base images + installs deps); later
  runs are cached and fast.
- Open **http://localhost:8080**. Register → the **first** account is the admin.
- Stop with `Ctrl-C`, or in another terminal: `docker compose down`.

> Tip: run detached with `docker compose up --build -d`, then
> `docker compose logs -f` to follow logs.

---

## What's in the two images

### `api` — `server/Dockerfile`
A single-stage Node 20 image that runs Express via `tsx`.

- **`FROM node:20-bookworm-slim` (not Alpine):** `better-sqlite3` is a *native*
  module. Debian (glibc) gets a prebuilt binary → fast install. Alpine (musl)
  would compile from source. A real "learn it the hard way" Docker gotcha.
- **Manifest-first copy + `npm ci`, then copy source:** Docker caches each
  instruction as a *layer*. By copying `package.json` files and installing deps
  **before** the source, editing code doesn't re-run the install. Huge speedup.
- **Workspaces:** the build context is the repo **root** (not `server/`) because
  the API imports the local `@foodly/shared` workspace package.

### `web` — `client/Dockerfile` (multi-stage)
- **Stage 1 (`build`)**: a full Node image compiles the React app → `client/dist`.
- **Stage 2**: a tiny `nginx:alpine` image. We `COPY --from=build` only the built
  files. The final image has **no Node, no source, no dev deps** — just static
  files + Nginx. That's the point of multi-stage: big toolchain to build, small
  image to ship.

`client/nginx.conf` does two jobs:
- **SPA fallback** (`try_files … /index.html`) so deep links like `/cookbook` work.
- **Reverse proxy** `/api/*` → `http://api:4000`, so the browser uses one origin
  (no CORS).

---

## Where the data lives (the most important lesson)

The SQLite file is **not** inside the api container. Compose mounts a named
**volume** `db-data` at `/data`, and the server writes to `DB_PATH=/data/foodly.db`
(see `server/src/db.ts` and `compose.yaml`). Prove it:

```bash
docker compose up --build -d          # start
# … register an account in the browser …
docker compose down                    # containers destroyed
docker compose up -d                   # start again
# → your account is STILL THERE (the volume persisted)

docker compose down -v                 # the -v also deletes the volume
docker compose up -d
# → fresh, empty database
```

If the DB were inside the container instead of on the volume, step 1's `down`
would have wiped your data. That's why stateful data always goes on a volume.

---

## Config & secrets

The api reads config from environment variables (never baked into the image):

- `JWT_SECRET` — signing secret for tokens. Defaults to a dev value; override it:
  ```bash
  JWT_SECRET="a-long-random-string" docker compose up --build
  ```
  or put it in a `.env` file next to `compose.yaml` (it's git-ignored).
- `ADMIN_EMAILS` — comma-separated admin emails (the first user is admin anyway).
- `DB_PATH` — set to `/data/foodly.db` by compose.

---

## Handy commands

```bash
docker compose up --build        # build + run (foreground)
docker compose up -d             # run detached (background)
docker compose logs -f           # follow logs from both services
docker compose logs -f api       # just the API
docker compose ps                # what's running
docker compose exec api sh       # shell INTO the api container
docker compose down              # stop & remove containers (KEEP volume/data)
docker compose down -v           # also delete the volume (WIPE data)
docker images                    # list built images and sizes
```

---

## Local dev vs Docker

This Docker setup is **production-shaped** (Nginx serves a built bundle). For
fast live-editing with hot reload, the original workflow is still best:

```bash
npm run dev      # Vite (:5173) + Express (:4000) on your host, instant reload
```

Use `npm run dev` while coding; use `docker compose up` to run/test the real,
shippable artifact.

---

## Where this goes next (AWS)

These same images are what cloud container platforms run:
- **AWS App Runner** — give it the image, it serves it.
- **ECS Fargate** — run the `api` image as a scaling task behind a load balancer.
- **Lambda container images** — package the API as a Lambda image.

On any multi-instance cloud platform you'd swap SQLite for **DynamoDB or RDS**
(many container copies can't share one SQLite file). See `AWS_DEPLOYMENT.md`.
