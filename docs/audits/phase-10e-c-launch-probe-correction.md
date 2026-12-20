# Phase 10E-C — Launch probe correction and protected deployment path

**Prepared (UTC):** 2026-12-16T14:20:00Z  
**Continues:** [phase-10e-production-launch-probe-verification.md](./phase-10e-production-launch-probe-verification.md)  
**Production (current deploy):** `b1fcb06` on https://www.digitalmusicdatabase.com  
**Correction commit (local + remote branch):** `0a4df8b9a92ff4e3228c513d3f7d832745b2187a`

---

## 1. Follow-up fix inspection

### 1.1 Ancestry

| Commit | Parent | Role |
|--------|--------|------|
| `f2244cd` | `fe26aa8` | Production baseline before launch probe |
| `b1fcb06` | `f2244cd` | Deployed: `classifyLaunchTableProbe` + route wire-up |
| **`0a4df8b`** | **`b1fcb06`** | **Probe transport fix** (HEAD → `limit(1)` select) |

Branch: **`fix/launch-probe-readiness-10e`** (tracks `origin/fix/launch-probe-readiness-10e`).  
Merge-base with `f2244cd`: confirmed ancestor chain intact.

### 1.2 Exact diff `b1fcb06..0a4df8b` (only these files)

| File | Δ |
|------|---|
| `lib/launch-table-readiness.ts` | `probeLaunchTable` uses `select("id").limit(1)`; adds `LaunchTableSelectQuery` type |
| `lib/launch-table-readiness.test.mjs` | Mocks updated for `.select().limit()` chain |

**Not included:** `app/api/launch/status/route.ts` (unchanged since `b1fcb06`), billing, Stripe, ringtone, signup, password-recovery, `package.json`, audit docs.

### 1.3 Classification behavior (unchanged logic, new probe transport)

| Case | `classifyLaunchTableProbe` | Covered in tests |
|------|----------------------------|------------------|
| Missing relation (`PGRST205`, `42P01`, message hints) | `ok: false`, `Missing table or API exposure: …` | **Yes** |
| Existing table (no error, HTTP 200) | `ok: true`, Ready | **Yes** (classify + `probeLaunchTable` mock) |
| Permission denied (`42501`) | `ok: false`, raw message (not labeled “missing”) | **Yes** |
| HTTP ≥ 400 without error object | `ok: false`, HTTP message | **Yes** (503) |
| Sensitive data | Responses expose **table name + generic message only** — no credentials, rows, or connection strings | **N/A** |

**Rationale:** Production on `b1fcb06` showed PostgREST **HEAD + count** returned **`error: null`** for absent `platform_errors` while SQL returned `42P01`. Non-HEAD `limit(1)` is the minimal transport change to surface `PGRST205` per PostgREST behavior.

No additional regression tests required beyond updated mocks; classifier cases unchanged from `b1fcb06`.

---

## 2. Deployment tree validation @ `0a4df8b` (isolated worktree)

| Command | Exit | When |
|---------|------|------|
| `node lib/launch-table-readiness.test.mjs` | **0** | 2026-12-16 Phase 10E-C |
| `npx tsc --noEmit` | **0** | same |
| `npx eslint lib/launch-table-readiness.ts app/api/launch/status/route.ts` | **0** | same |
| `npm run build` | **0** | same |

---

## 3. Protected repository workflow

### 3.1 GitHub configuration (inspected)

| Check | Result |
|-------|--------|
| `GET .../branches/main/protection` | **404** — API reports **“Branch not protected”** (no ruleset JSON returned) |
| Default branch | `main` |
| Merge methods allowed | merge commit, squash |

**Note:** Cursor agent **merge** of the PR was **blocked** (production-deploy policy) — owner must complete review/merge in GitHub UI or approved CI path.

### 3.2 Pull request prepared

| Field | Value |
|-------|--------|
| **PR** | [#25](https://github.com/zudon1226/music-data-base-/pull/25) |
| **Base** | `main` (`b1fcb06`) |
| **Head** | `fix/launch-probe-readiness-10e` (`0a4df8b`) |
| **Files in PR** | `lib/launch-table-readiness.ts`, `lib/launch-table-readiness.test.mjs` only |
| **State** | **OPEN**, **MERGEABLE** (as of 10E-C) |

**Actions not taken:** force-push, disable protection, direct push of `0a4df8b` to `main` (agent push blocked earlier), deploy before merge.

### 3.3 Owner merge steps

1. Review [PR #25](https://github.com/zudon1226/music-data-base-/pull/25).  
2. Merge to `main` (merge commit or squash — either is fine; tree should match `0a4df8b`).  
3. Wait for Vercel **Production** deployment **Ready**.  
4. Run §4 verification below.

---

## 4. Post-merge verification protocol (**NOT_VERIFIED** until merge)

Execute only after `main` includes `0a4df8b` and Production deploy is Ready.

| # | Check | Pass criteria |
|---|--------|----------------|
| 1 | **Deployed SHA** | `origin/main` = `0a4df8b` (or squash SHA containing same diff) |
| 2 | **Identity** | `GET /api/launch/supabase-server-identity` → `serverProjectRef`: **`aehuszoadgqtbkxsliyy`** |
| 3 | **SQL authority** | `to_regclass('public.platform_errors') is not null` → **`false`** (unchanged; no DDL) |
| 4 | **Launch JSON** | `tables[]` `platform_errors`: **`ok: false`**, message mentions missing table / API exposure |
| 5 | **Overall launch** | **`ok: false`** while `platform_errors` absent from catalog |
| 6 | **No DDL** | Confirm no migration applied in this phase |

**Pre-merge baseline (still current on `b1fcb06`):**

| Source | `platform_errors` | Overall `ok` |
|--------|-------------------|--------------|
| SQL catalog | **missing** | — |
| `GET /api/launch/status` | **Ready** | **true** |

---

## 5. Deployment and database status (now)

| Layer | Status |
|-------|--------|
| **Production app** | **`b1fcb06`** deployed, Vercel Ready |
| **Correction** | **`0a4df8b`** on branch + **PR #25** — **not on `main`** |
| **Launch false positive** | **ACTIVE** until PR merge + deploy |
| **Database** | **No changes** — `platform_errors` still missing; video/bucket gaps unchanged ([10C](./phase-10c-production-database-remediation-plan.md)) |

---

## Phase 10F — Read-only video security remediation preflight (prepared, not executed)

**Purpose:** Owner-authorized DDL later for `202612141200`; this section records **read-only** Production evidence only.

| Item | Production `aehuszoadgqtbkxsliyy` (SQL / [10E](./phase-10e-production-launch-probe-verification.md)) | Staging target (repo) | Apply in 10F? |
|------|--------------------------------------------------------------------------------------------------|------------------------|---------------|
| **`public.videos` policies** | `owners_*`, `platform_admin_full_access`, **`public_catalog_read`** | `videos_anon_read_clear_catalog`, `videos_authenticated_read_catalog_and_own` | **Authorized migration only** |
| **`storage.objects`** | `app_public_bucket_read_v2`, `app_bucket_select_boundary_v2`; **no** `videos_bucket_select_guard` / `app_authenticated_videos_bucket_read_v2` | Full bundle in `202612141200_video_catalog_rls_and_storage_guard.sql` | **Authorized migration only** |
| **Bucket visibility** | `songs` **public true**, `videos` **public true** | Staging private | **Separate bucket policy auth** |
| **Migration `202612141200`** | History absent; policies behind | Applied on staging | **Preflight** per [10C](./phase-10c-production-database-remediation-plan.md) §A.6 |
| **Signed playback** | App: `POST /api/videos/[id]/playback` + service `createSignedUrl` | Same code @ deploy SHA | **NOT_VERIFIED** live — owner browser smoke after any DB change |

**10F recommended read-only steps:** Re-run policy name query + bucket flags; optional anon Storage HTTP deny probe (document status codes only); owner `POST …/playback` on one **clear** catalog video; **no** writes, DDL, or bucket toggles.

---

## Checklists

### Deployment (owner)

- [ ] Merge [PR #25](https://github.com/zudon1226/music-data-base-/pull/25)  
- [ ] Vercel Production Ready @ `0a4df8b`  
- [ ] §4 HTTP + SQL verification  

### Database (unchanged)

- [ ] `202612141200` — separate authorization ([10C](./phase-10c-production-database-remediation-plan.md))  
- [ ] `platform_errors` DDL — separate authorization  
- [ ] Bucket `public` flags — separate authorization  

**No Google Play release.**

---

## Related

- [phase-10d-launch-probe-deployment-review.md](./phase-10d-launch-probe-deployment-review.md)  
- [public-beta-readiness-master-audit.md](./public-beta-readiness-master-audit.md)