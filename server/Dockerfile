# ─────────────────────────────────────────────────────────────────────────────
# Foodly API image  (Express + SQLite, run with tsx)
# ─────────────────────────────────────────────────────────────────────────────
# We use Debian "bookworm-slim" rather than Alpine ON PURPOSE: `better-sqlite3`
# is a NATIVE module. Debian uses glibc, so npm downloads a prebuilt binary and
# the install is fast. Alpine uses musl, which has no prebuild → it would compile
# from source (needs python3 + build tools). Slim Debian keeps things simple.
FROM node:20-bookworm-slim

# Everything happens under /app inside the container.
WORKDIR /app

# --- Dependency layer (cached) -------------------------------------------------
# Copy ONLY the manifests first. As long as these files don't change, Docker
# reuses the cached `npm ci` layer below — so editing source code doesn't trigger
# a full reinstall. This is the single most important Docker speed trick.
# We copy every workspace's package.json because this is an npm WORKSPACES repo
# (the server imports the local @foodly/shared package).
COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY client/package.json ./client/

# Install all workspace dependencies exactly as locked. `npm ci` is the
# reproducible, lockfile-driven install (vs `npm install` which can update it).
RUN npm ci

# --- Source layer --------------------------------------------------------------
# Now copy the code the API actually needs (shared schemas + the server).
COPY shared ./shared
COPY server ./server

# Runtime configuration.
ENV NODE_ENV=production
# The API listens on 4000; document it (compose keeps this PRIVATE to the network).
EXPOSE 4000

# Start the Express server. `start` runs `tsx src/index.ts` (see server/package.json).
CMD ["npm", "run", "start", "-w", "server"]
