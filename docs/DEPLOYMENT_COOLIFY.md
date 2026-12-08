# Brandyar — Coolify Production Deployment (Debian Base) & Backup Guide

Brandyar runs as a single Node.js 22 service (`server.ts` serving both `/api/*` and the production React bundle on port `3000`) built on **Debian 12 (`node:22-bookworm-slim`)** and connected to PostgreSQL 17 with `pgvector`.

> **Why Debian (`node:22-bookworm-slim`)?**  
> Unlike Alpine (`musl`), Debian uses standard `glibc`, includes full `tzdata` + `ca-certificates` + Node `Intl` locale data (important for Persian/Jalali dates, RTL formatting, and outbound TLS webhooks), and avoids `musl` DNS/native-binary quirks on Coolify Debian/Ubuntu hosts.

---

## 1. Two Ways to Deploy on Coolify

### Option A — Recommended: Coolify Managed PostgreSQL + Dockerfile Application
1. In Coolify, create a **PostgreSQL 17 (PGVector)** database resource (image: `pgvector/pgvector:pg17`) and keep its internal connection string (`DATABASE_URL`).
2. Create an **Application** from your Git repository with **Build Pack = `Dockerfile`**.
3. Set **Ports Exposes** to `3000` and assign your domain with **HTTPS / TLS** enabled.
4. Under **Storages (Persistent Volumes)**, mount a volume at `/app/storage/uploads` (runs as non-root `node` user, `uid:gid 1000:1000`).
5. Under **Health Check**, set Path = `/api/health` on Port = `3000` (the `Dockerfile` also embeds a native Node `HEALTHCHECK`).

### Option B — Full-Stack Docker Compose (`docker-compose.yml`)
1. Create a **Docker Compose** resource in Coolify pointing to `docker-compose.yml`.
2. Set required secrets (`POSTGRES_PASSWORD`, `SESSION_SECRET`, `APP_URL`) in Coolify's Environment Variables panel.
3. Coolify launches both `postgres` (`pgvector/pgvector:pg17`) and `app` (built from the Debian `Dockerfile`), persists `brandyar_pgdata` + `brandyar_storage`, and routes domain traffic to port `3000`.

---

## 2. Environment Variables (Coolify Secrets)

> **Coolify Tip:** Mark secret variables (`SESSION_SECRET`, `POSTGRES_PASSWORD`, `DATABASE_URL`, `S3_SECRET_ACCESS_KEY`, `GEMINI_API_KEY`) as **Runtime only** (uncheck *Available at Buildtime*) in Coolify so Docker builds don't emit `SecretsUsedInArgOrEnv` warnings.

| Variable | Recommended Value | Notes |
| --- | --- | --- |
| `NODE_ENV` | `production` | Serves prebuilt Vite static assets from `dist/`. |
| `PORT` | `3000` | Required internal container port. |
| `DATABASE_URL` | `postgresql://brandyar:<STRONG_PASS>@postgres:5432/brandyar` | Internal Coolify/Docker network or external PostgreSQL URL. |
| `DATABASE_SSL` | `false` (internal) / `require` (external) | Controls TLS validation for PostgreSQL pool. |
| `SESSION_SECRET` | 32+ random bytes (e.g. `openssl rand -hex 32`) | Signs HMAC-SHA256 Bearer session & API/reset token hashes. |
| `APP_URL` | `https://app.yourdomain.com` | Public HTTPS origin used in invite, reset, and lead-form links. |
| `STORAGE_DRIVER` | `local` (or `s3`) | Use `local` with persistent `/app/storage/uploads` volume, or `s3` for S3/MinIO. |
| `STORAGE_LOCAL_DIR` | `/app/storage/uploads` | Target mount directory when `STORAGE_DRIVER=local`. |
| `POSTGRES_USER` | `brandyar` | Used by `docker-compose.yml` Postgres container. |
| `POSTGRES_PASSWORD` | Strong random password | Used by `docker-compose.yml` Postgres container. |
| `POSTGRES_DB` | `brandyar` | Used by `docker-compose.yml` Postgres container. |

---

## 3. Healthcheck & Post-Deploy Smoke Verification

- Health endpoint: `GET /api/health` on port `3000` returns HTTP `200` with `{"ok": true, "status": "healthy", "database": "connected"}` (or HTTP `503` if PostgreSQL is unreachable).
- Database tables and `pgvector` extension (`CREATE EXTENSION IF NOT EXISTS vector`) are initialized automatically on boot/first request—no manual migration step is required.
- **Auth & First-Run Flow:** On a completely empty database, the login screen automatically opens the **Super Admin Bootstrap** form (`Start Clean` empty workspace selected by default); once the first user exists, all subsequent visitors land directly on **Sign In** and can switch languages anytime via the persistent language selector (`localStorage`).
- After registering the first Platform Super Admin account, open **Platform Admin → Server & Security Policies → Production Readiness & Coolify Checklist** to verify DB latency, `pgvector`, `SESSION_SECRET`, `APP_URL` HTTPS, and `/app/storage/uploads` writability.
- For client deployments, keep **Start Clean (Empty Workspace)** selected during sign-up or organization provisioning, or wipe sample data cleanly under **Core Settings → Workspace Reset & Clean Start**.

---

## 4. PostgreSQL & File Backup Verification

1. Enable **Scheduled Backups** on the PostgreSQL resource in Coolify.
2. Periodically verify backup integrity and archive contents from a maintenance shell:

```bash
# Create compressed logical backup
pg_dump "$DATABASE_URL" --format=custom --file="brandyar-$(date +%F).dump"

# Verify dump readability without altering live data
pg_restore --list "brandyar-$(date +%F).dump" | head -n 25
```

3. Back up the `/app/storage/uploads` (`brandyar_storage`) volume alongside PostgreSQL dumps, and use **Core Settings → Download Backup (JSON)** for per-workspace JSON snapshots.
