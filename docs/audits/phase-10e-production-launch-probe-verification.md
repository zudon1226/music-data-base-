# Phase 10E — Production launch probe deployment and verification

**Executed (UTC):** 2026-12-16T13:50:00Z  
**Prior:** [phase-10d-launch-probe-deployment-review.md](./phase-10d-launch-probe-deployment-review.md), [phase-10c-production-database-remediation-plan.md](./phase-10c-production-database-remediation-plan.md)  
**Production URL:** https://www.digitalmusicdatabase.com  
**Production Supabase:** `aehuszoadgqtbkxsliyy` (HTTP identity confirmed post-deploy)

**Boundaries:** No `platform_errors` DDL; no migration `202612141200`; no bucket changes. Read-only SQL + public HTTP only.

---

## Deployment status

| Item | Result |
|------|--------|
| Source tree | Isolated worktree `music-data-base--phase8w79-fe26aa8-isolated` @ parent **`f2244cd`** (not WIP `3b28842`) |
| **Deployed commit** | **`b1fcb0628a73e5694a09c937a4a2fa15f7992db2`** (`b1fcb06`) |
| Push | `origin/main` updated `f2244cd` → `b1fcb06` (fast-forward) |
| Vercel Production | Deployment **`dpl_CkqVbQxt6tqmPS4anognJ5aZBLei`** — **Ready** (~3m build); aliases include `www.digitalmusicdatabase.com` |
| Files in deploy commit | `lib/launch-table-readiness.ts`, `lib/launch-table-readiness.test.mjs`, `app/api/launch/status/route.ts` only |
| **Follow-up commit (local, not pushed)** | **`0a4df8b`** — probe uses `select("id").limit(1)` instead of HEAD/count (see §4) |

Unrelated isolated/WIP files (billing, ringtone script, audit docs) were **not** committed or deployed.

---

## Pre-deploy verification (isolated @ `f2244cd` + probe)

| Check | Result |
|-------|--------|
| `node lib/launch-table-readiness.test.mjs` | **PASS** (0) |
| `npx tsc --noEmit` | **PASS** (0) |
| `npx eslint lib/launch-table-readiness.ts app/api/launch/status/route.ts` | **PASS** (0) |
| `npm run build` | **PASS** (0) — before `b1fcb06` push |

---

## Post-deployment verification

### Identity and domain

| Check | Method | Result |
|-------|--------|--------|
| Production domain | `GET https://www.digitalmusicdatabase.com/api/launch/supabase-server-identity` | **`serverProjectRef`: `aehuszoadgqtbkxsliyy`**, `deploymentTier`: `production` |
| Git `origin/main` | GitHub | **`b1fcb06`** |

### SQL catalog authority — `platform_errors`

| Probe | Result (2026-12-16 post-deploy) |
|-------|----------------------------------|
| `to_regclass('public.platform_errors') is not null` | **`false`** |
| `select count(*) from public.platform_errors` | **`42P01`** relation does not exist |
| `pg_class` any schema `relname = platform_errors` | **0 rows** |

### Launch JSON vs SQL

| Source | `platform_errors` | Overall `ok` | Timestamp (sample) |
|--------|-------------------|--------------|-------------------|
| `GET /api/launch/status` (www) | **`ok: true`, `message: "Ready"`** | **`true`** (60/60 tables) | `2026-12-16T13:46:08.424Z` |
| Same on deployment host `music-data-base-7n1d7ld7q-…vercel.app` | **`ok: true`, Ready** | **`true`** | `2026-12-16T13:46:23.196Z` |
| SQL catalog | **Table absent** | — | — |

**Verdict:** **MISMATCH persists on `b1fcb06`** — launch gate still **false-green** for `platform_errors` despite authoritative SQL.

### Acceptance criterion (Phase 10E objective)

| Criterion | Result |
|-----------|--------|
| Missing required table reports **non-Ready** on Production | **FAIL** on deployed **`b1fcb06`** |

**Root cause (evidence-based):** Service-role PostgREST probe with **`HEAD` + `count: "exact"`** on `platform_errors` returns **`error: null`** on Production even though SQL reports `42P01`. Classifier in `lib/launch-table-readiness.ts` never runs on a missing-relation error.

**Prepared mitigation:** Local commit **`0a4df8b`** switches `probeLaunchTable` to **`select("id").limit(1)`** (non-HEAD). Tests/tsc/eslint **PASS** on isolated tree. **Not pushed** — owner must approve **`git push origin fix/launch-probe-readiness-10e:main`** (or merge PR) and re-run §4 checks.

---

## Read-only database security baseline (unchanged by app deploy)

Prepared for separate DB authorization; **not executed**.

| Area | Production `aehuszoadgqtbkxsliyy` (read-only SQL) |
|------|--------------------------------------------------|
| **`public.videos` policies** | `owners_delete`, `owners_insert`, `owners_update`, `platform_admin_full_access`, **`public_catalog_read`** — **no** `videos_anon_read_clear_catalog` |
| **`storage.objects` (video bundle)** | **`app_public_bucket_read_v2`** present; **`videos_bucket_select_guard`** **absent**; **`app_authenticated_videos_bucket_read_v2`** **absent** |
| **Bucket privacy** | **`songs`**: `public: true`; **`videos`**: `public: true` |
| **Migration `202612141200`** | **Not applied** (policy names match [10B](./phase-10b-deep-database-parity.md)) |
| **Signed video playback** | **NOT_VERIFIED** this phase (no owner browser `POST /api/videos/{id}/playback` probe) |

---

## Launch JSON sample (no secrets)

```json
{
  "ok": true,
  "platform_errors": {
    "name": "platform_errors",
    "ok": true,
    "message": "Ready"
  },
  "checkedAt": "2026-12-16T13:46:08.424Z"
}
```

Identity sample:

```json
{
  "ok": true,
  "serverProjectRef": "aehuszoadgqtbkxsliyy",
  "mode": "production",
  "deploymentTier": "production"
}
```

---

## Remaining Production blockers

1. **Launch integrity** — `platform_errors` SQL missing; launch **Ready** until **`0a4df8b`** (or SQL catalog gate) ships and verifies.  
2. **`202612141200`** video RLS + storage policies — **security-critical** ([10C](./phase-10c-production-database-remediation-plan.md) §A).  
3. **`platform_errors` table** — launch-blocking for true green status ([10C](./phase-10c-production-database-remediation-plan.md) §B).  
4. **Bucket `public` flags** on `songs`/`videos`.  
5. **Migration history** — no blanket `db push`.

---

## Next recommended phase — **10E-b** or **10F**

1. **Owner-authorized push** of **`0a4df8b`** to `main`; wait for Vercel Production Ready.  
2. Re-run: SQL `platform_errors_exists` + `GET /api/launch/status` — expect **`platform_errors.ok: false`**, overall **`ok: false`**.  
3. If still false-green: add **SQL catalog RPC** (authorized migration) or Supabase schema reload investigation.  
4. Continue **database authorization checklist** from [10D](./phase-10d-launch-probe-deployment-review.md) for `202612141200` and `platform_errors` DDL.

**No Google Play release.**

---

## Deployment authorization checklist (completed)

- [x] Parent **`f2244cd`**, not WIP `3b28842`  
- [x] Three-file commit only  
- [x] Tests, tsc, eslint, build before push  
- [x] Push to `origin/main` → Production build **Ready**  

## Deployment authorization checklist (pending)

- [ ] Push **`0a4df8b`** (HEAD → `limit(1)` probe)  
- [ ] Post-push §4 acceptance re-test  

## Database authorization checklist

Unchanged from [10D](./phase-10d-launch-probe-deployment-review.md) — **no DB work in Phase 10E**.

---

## Related documents

- [public-beta-readiness-master-audit.md](./public-beta-readiness-master-audit.md)
- [phase-10d-launch-probe-deployment-review.md](./phase-10d-launch-probe-deployment-review.md)