# ─────────────────────────────────────────────────────────────────────────────
# Foodly web image  (React build, served by Nginx)  — a MULTI-STAGE build
# ─────────────────────────────────────────────────────────────────────────────
# Stage 1 "build": a full Node image with all the tooling to compile the React
# app into static files. Stage 2 throws all that away and keeps only the built
# files + a tiny Nginx. Result: a small, production-only final image with no
# Node, no source, no dev dependencies.

# --- Stage 1: build the static site -------------------------------------------
FROM node:20-bookworm-slim AS build
WORKDIR /app

# Same cache-friendly manifest-first pattern as the API image.
COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY client/package.json ./client/
RUN npm ci

# The client build needs the shared schemas (imported via the @shared alias).
COPY shared ./shared
COPY client ./client

# Produces /app/client/dist (static HTML/CSS/JS).
RUN npm run build -w client

# --- Stage 2: serve with Nginx ------------------------------------------------
FROM nginx:alpine

# Our Nginx config: SPA fallback + reverse-proxy /api to the api container.
COPY client/nginx.conf /etc/nginx/conf.d/default.conf

# Copy ONLY the built static files from stage 1 (note: no Node in this image).
COPY --from=build /app/client/dist /usr/share/nginx/html

EXPOSE 80
# (The official nginx image already has the right CMD to start the server.)
