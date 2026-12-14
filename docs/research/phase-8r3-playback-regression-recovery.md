# Phase 8R.3 — Playback regression test environment recovery

**Date:** 2026-12-14  
**Main checkout:** `music-data-base-/`  
**Staging project ref:** `jzlegcbotqfzevtczwhx` (validated via main-checkout `.env.staging.local` during gate run)

---

## 1. Regression test inspection

| Item | Finding |
|------|---------|
| **Script** | `scripts/verify-video-playback-regression.mjs` |
| **Default base URL** | `BASE_URL` env or **`http://127.0.0.1:3000`** (line 10) |
| **Expects Next.js dev server?** | **Yes** — `scanBundle()` `fetch`es `BASE_URL + "/"` and client `/_next/static/*.js` chunks |
| **Readiness check** | Successful HTTP GET of home HTML (implicit; no separate health route) |
| **Unit section** | Loads `lib/canonical-video.ts` via jiti (compatibility + `getVideoPlaybackUrl` cases A–network) |
| **Gate step name** | `playback_regression_unit` in `scripts/verify-staging-video-storage-security-gate.mjs` |
| **Related staging dev helper** | `scripts/run-staging-dev.mjs` — loads `.env.staging.local`, **`PORT` default `3010`**, runs `npm run dev -- -p $PORT` |
| **Playback HTTP sub-gate** | `scripts/verify-staging-video-playback-http.mjs` hardcodes **`http://localhost:3010`** for `/api/videos/{id}/playback` (separate from regression default port) |

**Port occupancy (at recovery time):**

| Port | Listener | Notes |
|------|----------|--------|
| **3000** | Next dev via `node scripts/run-staging-dev.mjs` (main checkout cwd) | Used for **playback regression** bundle scan |
| **3010** | Next dev via parent clone `run-staging-dev` | Used by **signed_playback_http** gate step |

Regression and signed HTTP steps therefore rely on **two** healthy dev servers unless ports are aligned via `PORT` / `BASE_URL`.

---

## 2. Local server — reuse / startup

| Action | Result |
|--------|--------|
| **3000** | **Reused / confirmed** — process tree: `node scripts/run-staging-dev.mjs` → `next dev -p 3000`, cwd main checkout |
| **3010** | **Pre-existing** — parent-clone staging dev (not started in 8R.3; required for `signed_playback_http`) |
| **Second server on occupied port** | **Not started** |
| **Readiness (`3000`)** | `GET http://127.0.0.1:3000/` → **HTTP 200** |

**Documented startup (main checkout, when 3000 is free):**

```bash
cd music-data-base-
PORT=3000 node scripts/run-staging-dev.mjs
```

Optional explicit regression run:

```bash
BASE_URL=http://127.0.0.1:3000 node scripts/verify-video-playback-regression.mjs
```

---

## 3. Orchestrator fix (not a test bypass)

Phase 8R.2 gate **FAIL** on `playback_regression_unit` had two causes once the dev server existed:

1. **Missing server** → `fetch failed` on bundle scan (environment).
2. **Staging `NEXT_PUBLIC_*` injected into regression subprocess** → unit case **E** fails under private-bucket policy (`maySynthesizePublicPlaybackUrlFromStoragePath()` false for staging ref).

**Change:** `playbackRegressionChildEnv()` in `verify-staging-video-storage-security-gate.mjs` sets `BASE_URL` default `http://127.0.0.1:3000` and **does not** pass staging `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` into the regression child. Removed unused `VERIFY_VIDEO_PLAYBACK_SKIP_BUNDLE=1` (regression script never read it). All regression checks still run, including full bundle scan.

---

## 4. Regression run (standalone)

**Command:**

```text
BASE_URL=http://127.0.0.1:3000 node scripts/verify-video-playback-regression.mjs
```

| Metric | Value |
|--------|------:|
| Exit code | **0** |
| Base URL | `http://127.0.0.1:3000` |
| Checks passed | **14** / 14 (9 unit + 3 bundle + queue instrumentation) |
| Evidence | `tmp-shared-queue-evidence/video-playback-regression.json` |

---

## 5. Full staging video security gate

**Command (from `music-data-base-/`):**

```text
npm run verify:staging-video-security-gate
```

| Field | Value |
|-------|--------|
| Exit code | **0** |
| Overall status | **PASS** |
| `projectRef` | **jzlegcbotqfzevtczwhx** |
| `objectCount` | 6 |
| `purgeSuccess` | 6 |
| `anonVerifiedDenied` | 6 |

### Subprocess steps

| Step | Status |
|------|--------|
| `bucket_inventory_purge_anon_deny` | **PASS** |
| `policy_unit` | **PASS** |
| `storage_rls` | **PASS** |
| `signed_playback_http` | **PASS** |
| `cdn_cache_probe` | **PASS** |
| `playback_regression_unit` | **PASS** |

**Console summary:**

```json
{"phase":"8L","status":"PASS","objectCount":6,"purgeSuccess":6,"anonVerifiedDenied":6,"steps":[...],"evidenceDir":"tmp/phase8l-video-storage-security-gate/"}
```

**Evidence:** `tmp/phase8l-video-storage-security-gate/gate-run.json`, `summary.json`, `per-object-results.json`, `inventory-paths.json`.

---

## 6. Boundaries observed

- Staging only; no Production credentials or database access in this phase
- No migrations, policy changes, deploy, CDN purges beyond gate audit
- No git commit, push, merge, or branch operations
- Unrelated working-tree changes preserved
- Phase **8S** — **not started**

---

## 7. Remaining blockers

| Blocker | Severity |
|---------|----------|
| **Port split (3000 vs 3010)** | **Operational** — full gate PASS requires dev on **both** ports unless `verify-staging-video-playback-http.mjs` or `run-staging-dev` / `BASE_URL` defaults are aligned |
| **Gate orchestrator change uncommitted** | **Release hygiene** — `playbackRegressionChildEnv()` should ship with the video RC commit; not blocking local gate PASS |
| **Production acceptance** | **Out of scope for 8R.3** — per production-first workflow, live Production verification still required before release |

**Phase 8R.3 outcome:** Playback regression environment restored; staging video security gate **PASS** with ref `jzlegcbotqfzevtczwhx`.