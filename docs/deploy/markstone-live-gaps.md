# markstone.vitalworks.africa — live-deploy gap report

Captured 2026-12-31 against the running deploy at
`https://markstone.vitalworks.africa` (service `markstone-api.service` on
`vmi2134257`, Node 22.20.0, Postgres 16.16).

Health is **green** (`/api/v1/health → 200`, `/api/v1/session/bootstrap → 200`,
Postgres-backed storage confirmed). The items below are deltas vs. a
production-grade deploy, grouped by priority.

## P0 — blocks the surveyor experience

### 1. Google Maps satellite view is black / absent
**Symptom:** the satellite tab falls back to the offline CAD vector grid because
the Google Maps JS SDK never loads.

**Root cause:** `src/components/SatelliteGisMap.tsx:1151` reads
`import.meta.env.VITE_GOOGLE_MAPS_API_KEY` at component mount. Vite inlines
`VITE_*` vars **at build time**, not runtime — so the server env file is not
read by the browser bundle. The current `/etc/markstone/api.env` has no
`VITE_GOOGLE_MAPS_API_KEY`, which means `apiKey` resolves to the empty string
and the Satellite-GIS component correctly reveals the vector-only fallback.

**Fix (two steps):**
1. Add to `/etc/markstone/api.env`:
   ```
   VITE_GOOGLE_MAPS_API_KEY=<the restricted browser key from Google Cloud Console>
   ```
   The key must allow referrer `https://markstone.vitalworks.africa/*` and
   enable **Maps JavaScript API**, **Places API**, and **Static Maps API**
   (used by the preview thumbnails).

2. Rebuild with the var exported:
   ```bash
   sudo -u markstone -H bash -c '
     export PATH=/opt/nodejs-22/bin:$PATH
     set -a; . /etc/markstone/api.env; set +a
     cd /opt/markstone/current && npx vite build
   '
   systemctl restart markstone-api
   ```
   The hashed bundle filename changes (so SPA cache busts automatically).

**Acceptance:** `curl -sS https://markstone.vitalworks.africa/assets/index-*.js |
strings | grep -o 'AIza[A-Za-z0-9_-]\{30,\}'` returns the restricted key; the
Satellite tab renders Google tiles.

### 2. "Unable to preventDefault inside passive event listener" spam
**Status:** **Fixed** in commit `653f8ee` and redeployed.

**Was:** `src/components/ParcelVectorCanvas.tsx:319` used React's `onWheel`
synthetic handler and called `e.preventDefault()` inside it. React 17+ attaches
wheel handlers passively, so the call was ignored and the browser logged a
warning on every tick.

**Now:** a native `wheel` listener is attached via `useEffect` with `{ passive:
false }` so scroll-to-zoom works without scrolling the host page and without
polluting devtools.

## P1 — visible polish

### 3. Static assets cache for 0 seconds
Vite names assets with 8-char content hashes
(`assets/index-D93NO9Ap.js`), so they are safe to cache forever. Today Express
serves them with `cache-control: public, max-age=0`, meaning every reload
refetches ~2 MB of JS/CSS/fonts.

**Fix:** either (a) teach nginx to send `Cache-Control: public, max-age=31536000,
immutable` for `/assets/*` and `no-cache` for `/`, or (b) pass `maxAge:
'1y', immutable: true` to `express.static(distDir, …)` in `server.ts`. Option
(a) is simpler and keeps the Node layer cache-agnostic.

### 4. HSTS header missing
The vhost doesn't set `Strict-Transport-Security`. One mis-typed `http://` URL
leaks a session token through plaintext.

**Fix:** add to the TLS `server {}` block in
`/etc/nginx/sites-available/markstone.vitalworks.africa.conf`:
```
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
```
Reload nginx. (Don't set `preload` until the whole `*.vitalworks.africa` tree is
HTTPS-only and you're ready to submit.)

### 5. Express fingerprinting leak
Every API response advertises `X-Powered-By: Express`. One-line fix in
`server.ts` near the `app = express()` line:
```ts
app.disable('x-powered-by');
```

### 6. No Content-Security-Policy
All inline eval allowed, no origin restrictions. The app loads from a small
set of trusted hosts (maps.googleapis.com, maptiler, firebaseapp.com) so a
reasonable starter policy is cheap to add. Low risk right now (no user
auth chain reaches the live app yet) but needed before the first external
account signs in.

### 7. SSR-blind fallback — page serves even when `server.ts` can't reach Postgres
`server.ts:3380` boots unconditionally and `isPostgresConfigured()` is only
checked per-request. If the DB goes down the UI will appear to work but every
write 500s. Add a readiness probe (`/ready`) that fails when the pool is
unhealthy, and point the systemd unit at it (`ExecStartPost=curl -f
http://127.0.0.1:3730/ready`).

## P2 — nice-to-have / longer-term

### 8. Drizzle-kit push is destructive
Today redeploy runs `drizzle-kit push`, which drops/recreates columns on any
schema diff and loses data. Switch to generated migrations
(`drizzle-kit generate` locally → commit → `drizzle-kit migrate` on deploy)
before the first real user hits the DB.

### 9. No automated backups
Postgres is on local disk with no snapshotting or WAL archive. A `pg_dump`
cronjob to `/var/backups/markstone/` plus off-box replication is the minimum
before any workspace onboards.

### 10. Logs land in journald only
No log aggregation (loki/grafana already run on this box per systemd listing).
Ship `markstone-api.service` output into loki so the existing Grafana dashboard
covers it.

### 11. No deploy automation
Every release requires manual rsync + build on the server. Add a GitHub
Action that runs on push to `main`:
1. SSH to the box (secret `VITAL_SSH_KEY`)
2. rsync the working tree (exclude `node_modules`, `dist`, `.git`)
3. `npm install && vite build` as user `markstone`
4. `ln -sfn … /opt/markstone/current`
5. `systemctl restart markstone-api`
6. curl `/api/v1/health` and fail the run on non-200

### 12. No Sentry / error aggregation
`glitchtip` is already running on this VPS (self-hosted Sentry). Add
`@sentry/browser` + server-side `@sentry/node` with DSNs sourced from
`/etc/markstone/api.env`.

### 13. Chunk > 500 kB warning in build
Current bundle `assets/index-D93NO9Ap.js` is 1.8 MB (438 kB gzipped). Split
on Google Maps JSApi loader and the Drizzle client (which ships ~200 kB
unused to the browser) with `build.rollupOptions.output.manualChunks`.

### 14. Static files served by Node, not nginx
Nginx is proxying everything (including fonts, CSS, JS) to Node on 3730.
A simple `location /assets/ { alias /opt/markstone/current/dist/assets/; …
}` would let nginx answer those directly, cutting the Node CPU footprint
and improving p95 TTFB.

## Fix plan (ordered for landing this week)

| # | Scope | Owner | Risk | Blocks demo? |
|---|---|---|---|---|
| 1 | Provision Google Maps API key + rebuild | **ops / user** | low | **yes** |
| 2 | `app.disable('x-powered-by')` + HSTS header | dev | low | no |
| 3 | nginx cache-control for `/assets/*` + direct-serve from disk | dev | low | no |
| 4 | Health → Ready probe with DB check | dev | low | no |
| 5 | Switch drizzle push → generated migrations | dev | medium | no (but blocks first user) |
| 6 | GitHub Action for rolling deploy | dev | low | no |
| 7 | pg_dump cron + off-box copy | ops | low | no (but blocks first user) |
| 8 | CSP policy + Sentry wiring | dev | medium | no |
| 9 | Chunk split for Maps + Drizzle | dev | low | no |
| 10 | loki log shipping | ops | low | no |

### What I need from you to unblock #1

A Google Cloud API key restricted to:
- HTTP referrer `https://markstone.vitalworks.africa/*`
- APIs enabled: Maps JavaScript API, Places API, Static Maps API

Paste it into the next conversation — I'll put it in `/etc/markstone/api.env`
and trigger a rebuild. Nothing else blocks the satellite demo.
