# Phase 10F — Production video & storage readiness preflight (read-only)

**Executed (UTC):** 2026-12-16T14:30:00Z  
**Production Supabase:** `aehuszoadgqtbkxsliyy`  
**Staging Supabase:** `jzlegcbotqfzevtczwhx`  
**Continues:** [phase-10e-c-launch-probe-correction.md](./phase-10e-c-launch-probe-correction.md), [phase-10c-production-database-remediation-plan.md](./phase-10c-production-database-remediation-plan.md)

**Method:** Read-only `supabase db query --read-only`; public HTTPS only. **No** DDL/DML, migrations, bucket toggles, merges, or credentials in this report.

**Legend:** **PASS** | **FAIL** | **DIFFERENT** | **BLOCKED** | **NOT_VERIFIED**

---

## Executive verdicts

| Phase | Verdict | Summary |
|-------|---------|---------|
| **10E-C acceptance** | **FAIL / BLOCKED** | [PR #25](https://github.com/zudon1226/music-data-base-/pull/25) **OPEN**; Production still **`b1fcb06`**; launch false-positive **active** |
| **10F video/storage preflight** | **FAIL** (Production vs repo/staging) | **`202612141200` not applied**; anon metadata + storage posture **weaker** than staging |

---

## Step 1 — Merge and deployment status (inspected, not merged by agent)

| Check | Evidence (2026-12-16) | Classification |
|-------|------------------------|----------------|
| [PR #25](https://github.com/zudon1226/music-data-base-/pull/25) | **`state: OPEN`**, `mergeCommit: null` | **BLOCKED** |
| `origin/main` SHA | **`b1fcb0628a73e5694a09c937a4a2fa15f7992db2`** (`b1fcb06`) | **Production deploy parent** |
| Expected correction | **`0a4df8b`** on branch `fix/launch-probe-readiness-10e` only | **NOT on main** |
| Vercel Production | **`music-data-base-7n1d7ld7q-…`** — **Ready**, `target: production`, aliases `www.digitalmusicdatabase.com` | **Matches `b1fcb06` era** |
| Vercel Preview (PR branch) | **`music-data-base-hj6exany2-…`** / `git-fix-launch-f19cb2-…` — **Ready** | **Preview only**; uses **staging** Supabase (see §2 note) |

**Exact Production deployment SHA (app):** **`b1fcb06`** (not `0a4df8b`).

---

## Step 2 — Phase 10E-C §4 acceptance (Production)

### 2.1 Production server identity

| Field | Value | Classification |
|-------|--------|----------------|
| URL | `GET https://www.digitalmusicdatabase.com/api/launch/supabase-server-identity` | — |
| `serverProjectRef` | **`aehuszoadgqtbkxsliyy`** | **PASS** |
| `deploymentTier` | `production` | **PASS** |

### 2.2 SQL catalog authority — `platform_errors`

| Environment | `to_regclass('public.platform_errors') is not null` |
|-------------|-----------------------------------------------------|
| **Production** | **`false`** |
| Staging (context) | **`true`** |

### 2.3 Launch JSON (Production `b1fcb06`)

| Field | Value |
|-------|--------|
| `checkedAt` | `2026-12-16T14:23:24.171Z` |
| `platform_errors.ok` | **`true`** |
| `platform_errors.message` | **`Ready`** |
| Overall `ok` | **`true`** (0 failing tables) |

### 2.4 Acceptance criteria

| Criterion | Result | Classification |
|-----------|--------|----------------|
| Missing table reported **not Ready** | **`platform_errors` still Ready** vs SQL absent | **FAIL** |
| Overall `ok: false` while required table absent | **`ok: true`** | **FAIL** |

### 2.5 Diagnosis (no downgrade)

Production remains on **`b1fcb06`**, which uses PostgREST **HEAD/count** probes that return **`error: null`** for absent `platform_errors`. **Correction `0a4df8b` is not deployed** because **PR #25 is not merged**.

**PR Preview limitation:** Preview deployment `git-fix-launch-f19cb2-…` reports `serverProjectRef: **jzlegcbotqfzevtczwhx**` (staging). Staging **has** `platform_errors` → Preview launch **cannot** validate Production missing-table behavior even after merge.

**Required owner action:** Merge **PR #25**, wait for Vercel Production **Ready** at **`0a4df8b`**, re-run §2.3–2.4. If still **FAIL**, escalate to SQL catalog gate ([10C](./phase-10c-production-database-remediation-plan.md) §B).

### 2.6 Phase 10E-C acceptance verdict

**FAIL / BLOCKED** — merge pending; Production evidence shows **continued false-positive**.

---

## Step 3 — Phase 10F read-only video & storage preflight

### 3.1 `public.videos` RLS (live SQL policy names)

| Policy | Production roles/cmd | Staging roles/cmd |
|--------|----------------------|-------------------|
| `owners_delete` / `insert` / `update` | authenticated | **MATCH** |
| `platform_admin_full_access` | authenticated ALL | **MATCH** |
| **SELECT (catalog)** | **`public_catalog_read`** — anon + authenticated | **`videos_anon_read_clear_catalog`** (anon), **`videos_authenticated_read_catalog_and_own`** (authenticated) |

**Production `public_catalog_read` expression (read-only):** **`qual` = `true`** for SELECT → **unrestricted anon/authenticated metadata read**. **DIFFERENT** / security **FAIL** vs staging (`moderation_state = 'clear'` pattern).

### 3.2 `storage.objects` policies (video bundle)

| Policy | Production | Staging |
|--------|------------|---------|
| `app_public_bucket_read_v2` | **Present** — bucket list **includes `videos`** | **Present** — **`videos` excluded** from anon-capable list |
| `app_bucket_select_boundary_v2` | Present | Present |
| `videos_bucket_select_guard` | **Absent** | **Present** |
| `app_authenticated_videos_bucket_read_v2` | **Absent** | **Present** |

**Production `app_public_bucket_read_v2` qual (prefix):**  
`(bucket_id = ANY (ARRAY['songs', 'videos', 'covers', ...]))` — **DIFFERENT** (includes **`videos`**).

**Staging qual (prefix):**  
`(bucket_id = ANY (ARRAY['songs', 'covers', 'albums', ...]))` — **no `videos`**.

### 3.3 Bucket visibility (`storage.buckets`)

| Bucket | Production `public` | Staging `public` |
|--------|---------------------|------------------|
| `songs` | **true** | **false** |
| `videos` | **true** | **false** |

**Classification:** **DIFFERENT** / **FAIL** for Production hardening vs staging and vs `lib/video-private-bucket-policy.ts` intent (private bucket + signed playback).

### 3.4 Migration `202612141200` (repo + history)

**Source file:** `supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql`

| Effect | Summary |
|--------|---------|
| `public.videos` | Replace `public_catalog_read` with clearance-based anon/authenticated SELECT |
| `storage.objects` | Add `videos_bucket_select_guard`, `app_authenticated_videos_bucket_read_v2`; narrow `app_public_bucket_read_v2`; rewrite `app_bucket_select_boundary_v2` |
| Preflights | Requires `videos.moderation_state`, `is_platform_admin()`, `storage_policy_is_platform_admin()` |

| `schema_migrations` row `202612141200` | Production | Staging |
|----------------------------------------|------------|---------|
| Exists | **`false`** | **`true`** |

**Classification:** Production **BLOCKED** until owner-authorized DDL apply + post-apply probes ([10C](./phase-10c-production-database-remediation-plan.md) §A).

### 3.5 Signed video playback enforcement

| Layer | Evidence | Classification |
|-------|----------|----------------|
| **App code** | `POST /api/videos/[id]/playback` + `evaluateVideoSignedPlaybackAccess`; Production ref in signed-playback enablement lists | **PASS** (static/repo) |
| **Local unit tests** | `lib/video-private-bucket-policy.test.mjs` **PASS**; `video-playback-access.test.mjs` runnable via jiti on isolated tree | **PASS** (local only) |
| **Production HTTP** | `POST …/playback` with random UUID → **404** `NOT_FOUND` (no signed URL leaked) | **PASS** (denial probe only) |
| **Production clear-catalog video** | No entitled row exercised; no signed URL response captured | **NOT_VERIFIED** |
| **DB/Storage vs app** | Public bucket + `public_catalog_read` + `videos` in `app_public_bucket_read_v2` | **FAIL** — **direct anonymous Storage/object risk** not fully HTTP-probed without object paths |

### 3.6 Anonymous direct read exposure (Production evidence)

| Vector | Production state | Risk |
|--------|------------------|------|
| Video **metadata** via PostgREST/RLS | `public_catalog_read` **`true`** | **High** — non-clear rows potentially readable |
| **Storage** policy path | `videos` in `app_public_bucket_read_v2` + buckets **public** | **High** — complements weak app-only signing |
| Mitigation in app | Signed playback route for player | **Partial** — does not remove DB/Storage gaps |

### 3.7 Routes and test coverage (repository)

| Area | Routes / libs | Automated coverage |
|------|---------------|-------------------|
| Playback | `app/api/videos/[id]/playback/route.ts` | `lib/video-playback-access.test.mjs`, `scripts/verify-video-playback-regression.mjs` (staging gate script) |
| Download | `app/api/videos/[id]/download/route.ts` | Paid-listener / media-download verifiers (partial) |
| Upload | `app/api/video-upload/route.ts`, `lib/desktop-video-upload-runner.ts` | Studio/upload verifiers (not Production-run) |
| Launch probe | `app/api/launch/status/route.ts` | `lib/launch-table-readiness.test.mjs` |
| Staging storage gate | — | `scripts/verify-staging-video-storage-security-gate.mjs` — **NOT run** against Production this phase |

**Classification:** Production live matrix **NOT_VERIFIED**; staging-oriented scripts **NOT_VERIFIED** on `aehuszoadgqtbkxsliyy`.

---

## Phase 10F verdict

**FAIL** for Production video/storage readiness relative to staging and repo @ `f2244cd` / `202612141200`. Application-signed playback path exists but **database and bucket posture remain misaligned**. Remediation requires **authorized** migration apply and separate bucket-privacy decision — not performed in 10F.

---

## Remaining launch blockers

### P0

| Blocker | Classification |
|---------|----------------|
| Merge **PR #25** + verify launch probe on Production (`0a4df8b`) | **BLOCKED** (open PR) |
| **`202612141200`** not on Production | **FAIL** / security |
| **`platform_errors`** missing + launch false-positive on **`b1fcb06`** | **FAIL** |

### P1

| Blocker | Classification |
|---------|----------------|
| Production `songs`/`videos` buckets **public: true** | **DIFFERENT** |
| Production signed playback E2E (clear catalog) | **NOT_VERIFIED** |
| Anon Storage HTTP deny proof (no object URLs in report) | **NOT_VERIFIED** |

---

## Next safest actionable phase

1. **Owner:** Merge [PR #25](https://github.com/zudon1226/music-data-base-/pull/25) → confirm Production **`0a4df8b`** → re-run 10E-C §2 (expect `platform_errors` **not Ready**, overall **`ok: false`**).  
2. **Phase 10G:** Owner-authorized Production apply of **`202612141200`** with policy backup + §3.1–3.3 re-probe (read-only after apply).  
3. **Parallel:** Authorized `platform_errors` migration **or** launch-list product decision.

**Google Play:** remains **on hold**.

---

## Related

- [staging-production-parity-audit.md](./staging-production-parity-audit.md)  
- [public-beta-readiness-master-audit.md](./public-beta-readiness-master-audit.md)