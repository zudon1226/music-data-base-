# Phase 10D — Production launch probe deployment preparation

**Prepared (UTC):** 2026-12-16T12:35:00Z  
**Prior plan:** [phase-10c-production-database-remediation-plan.md](./phase-10c-production-database-remediation-plan.md)  
**Production app:** https://www.digitalmusicdatabase.com  
**Production deploy SHA (audited):** `f2244cdf15347b8d9955715f9ca2cdecbb63ab7c` (`f2244cd`)  
**Production Supabase (repo lock):** `aehuszoadgqtbkxsliyy` — `lib/supabase-config-constants.ts`  
**Staging Supabase:** `jzlegcbotqfzevtczwhx`

**Boundaries:** No commit, push, deploy, migrations, DB writes, storage changes, or credential publication. Read-only Production HTTP + SQL catalog probes only.

---

## 1. Launch probe code scope (verified)

### 1.1 Files required for **deployment** (narrow correction only)

| File | Role | Deploy? |
|------|------|---------|
| `lib/launch-table-readiness.ts` | `classifyLaunchTableProbe`, `probeLaunchTable` — fail-closed on missing-relation codes and HTTP ≥ 400 | **Yes** |
| `app/api/launch/status/route.ts` | `checkTable` → `probeLaunchTable(supabase, tableName)` | **Yes** |
| `lib/launch-table-readiness.test.mjs` | Regression tests (mocks; no DB) | **Repo / CI only** — not required at runtime |

**Runtime diff** (`app/api/launch/status/route.ts` vs `f2244cd`):

- Adds import `probeLaunchTable` from `@/lib/launch-table-readiness`.
- Replaces inline `select("*", { head: true })` + `ok: !error` with `return await probeLaunchTable(supabase, tableName)`.

**`lib/launch-table-readiness.ts` behavior:**

- Probe uses `select("id", { head: true, count: "exact" })`.
- Missing table: `PGRST205`, `42P01`, or message hints → `ok: false`, message prefixed `Missing table or API exposure:`.
- HTTP status ≥ 400 without error object → `ok: false`.

### 1.2 Explicitly **out of scope** for launch-probe deployment

| File / change | Reason |
|---------------|--------|
| `lib/auth-password-recovery-flow.test.mjs` | Phase 10C harness only; **no** `auth-password-recovery-flow.ts` or `app/page.tsx` changes in probe scope |
| `lib/signup-account-activation.test.mjs` | Unrelated to launch route |
| WIP billing / stripe / ringtone / `package.json` `verify:public-beta-support` change | Unrelated; must **not** ship with probe-only deploy |
| `lib/platform-control-center-service.ts` | Still uses `ok: !result.error` for table slice — **follow-up**, not in this deploy |

### 1.3 Password-recovery test workflow

| Check | Result |
|-------|--------|
| Registered in `package.json`? | **No** — not wired to any `verify:*` script |
| Requires Production credentials? | **No** — mocks `window`, uses `createTsJiti()` only |
| Recommended pre-deploy manual command | `node lib/auth-password-recovery-flow.test.mjs` (optional QA; **not** a deploy gate unless owner adds `verify:launch-table-readiness`) |

**Suggested future script (not implemented this phase):**

```text
"verify:launch-table-readiness": "node lib/launch-table-readiness.test.mjs"
```

---

## 2. Verification results (exact)

**Environment note:** Commands run on operator host, 2026-12-16.

### 2.1 Unit tests

| Command | Worktree | Exit | Notes |
|---------|----------|------|-------|
| `node lib/launch-table-readiness.test.mjs` | `music-data-base-/` (WIP) | **0** | PASS |
| `node lib/auth-password-recovery-flow.test.mjs` | WIP clone | **0** | PASS; out of deploy scope |
| `node lib/signup-account-activation.test.mjs` | WIP clone | **0** | PASS (asserts `isSelfServeCreatorSignupType`) |
| `node lib/signup-account-activation.test.mjs` | `music-data-base--phase8w79-fe26aa8-isolated` @ `f2244cd` | **1** | **FAIL** — stale assert `isCreatorSelfSignupEnabled` on isolated copy; **do not** use isolated test file for signup QA without syncing WIP version |

### 2.2 TypeScript

| Command | Worktree | Exit |
|---------|----------|------|
| `npx tsc --noEmit` | WIP `music-data-base-/` @ `3b28842` + local changes | **0** |
| `npx tsc --noEmit` | Isolated @ `f2244cd` + probe files | **0** |

### 2.3 ESLint

| Command | Exit | Notes |
|---------|------|-------|
| `npx eslint lib/launch-table-readiness.ts app/api/launch/status/route.ts` | **0** | Isolated worktree |

Full `npm run lint` (repo-wide): **not run** this phase.

### 2.4 Production build

| Command | Worktree | Exit | Notes |
|---------|----------|------|-------|
| `npm run build` | WIP `music-data-base-/` | **0** | Includes **unrelated** modified billing/support files — not a pure probe-only tree |
| `npm run build` | Isolated `f2244cd` + probe delta only | **0** | **Authoritative** narrow-tree build for deploy authorization |

### 2.5 Skipped / not run

| Check | Status |
|-------|--------|
| `npm run lint` (full repo) | **Skipped** |
| Post-deploy Production `GET /api/launch/status` | **Skipped** — requires deploy authorization first |
| Live PostgREST probe with service role | **Skipped** — no credentials in automation |

---

## 3. Deployment review record

### 3.1 Git state

| Location | Branch / HEAD | vs Production `f2244cd` |
|----------|----------------|-------------------------|
| WIP clone `music-data-base-/` | `main` @ `3b288420d8257c8b1ceb8b1125953543c8777930` (`3b28842`) | **1 commit ahead** (`3b28842` producers harness); **many unstaged paths**; **not** Production parent |
| Isolated worktree `music-data-base--phase8w79-fe26aa8-isolated` | Detached @ **`f2244cd`** | **Matches Production deploy parent** + uncommitted probe files only |

Merge-base: `fe26aa8` → `f2244cd` → (`3b28842` on WIP only).

### 3.2 Changed files — launch probe only

**Tracked modification:**

```diff
app/api/launch/status/route.ts | +2 −6 (import probeLaunchTable; delegate checkTable)
```

**New (untracked on both trees):**

- `lib/launch-table-readiness.ts`
- `lib/launch-table-readiness.test.mjs`

### 3.3 Unrelated WIP on `music-data-base-/` (must exclude from probe deploy)

Modified tracked (examples): `.gitignore`, multiple `lib/billing/*`, `lib/ringtone-*`, `lib/sales-stripe-checkout.ts`, `lib/sponsor-stripe-checkout.ts`, `lib/signup-account-activation.test.mjs`, `scripts/verify-public-beta-support.mjs`, `package.json` (redaction test prepended to `verify:public-beta-support`).

Untracked: large `docs/audits/`, `docs/research/*`, migrations, other tests — **not** part of probe deploy.

### 3.4 Proposed deployment tree

| Item | Value |
|------|--------|
| **Parent commit** | `f2244cdf15347b8d9955715f9ca2cdecbb63ab7c` (`f2244cd`) |
| **Intended delta** | 3 files: `lib/launch-table-readiness.ts`, `lib/launch-table-readiness.test.mjs`, `app/api/launch/status/route.ts` |
| **Proposed SHA** | **Not created** — no commit this phase |
| **Recommended source tree** | Isolated worktree @ `f2244cd` + probe files (validated `npm run build` exit **0**) |

### 3.5 Risks

| Risk | Severity | Mitigation |
|------|----------|------------|
| Deploying WIP `main` accidentally bundles billing/stripe changes | **High** | Commit/deploy **only** the 3 probe files on `f2244cd` parent |
| Launch still **Ready** if PostgREST returns success without `error` | **Medium** | Post-deploy compare JSON to SQL catalog ([10C](./phase-10c-production-database-remediation-plan.md) §B); add SQL catalog script later if needed |
| Overall launch `ok` may flip **false** when `platform_errors` correctly fails | **Expected** | Document as success criterion after deploy |
| `platform-control-center` still weak-probes tables | **Low** | Separate follow-up |

---

## 4. Read-only Production verification (pre-deploy baseline)

**Authority:** SQL catalog on ref `aehuszoadgqtbkxsliyy` overrides launch JSON for **table existence**.

### 4.1 Captured baseline (Phase 10D, read-only)

| Check | Method | Result |
|-------|--------|--------|
| Supabase project | Repo + CLI `--remote=aehuszoadgqtbkxsliyy` | **`aehuszoadgqtbkxsliyy`** |
| Deployed app SHA | Prior audits ([10A](./phase-10a-production-code-staging-preview-alignment.md)) | **`f2244cd`** — **NOT re-queried** Vercel API this phase |
| `platform_errors` exists | `to_regclass('public.platform_errors') is not null` | **`false`** |
| `GET /api/launch/status` → `platform_errors` | Public HTTP | **`ok: true`, `message: "Ready"`** (sample `checkedAt`: `2026-12-16T12:15:20.301Z`; overall `ok: true`, 60/60 tables) |
| `public.videos` policies | `pg_policies` | **`owners_delete, owners_insert, owners_update, platform_admin_full_access, public_catalog_read`** (5) — **no** `videos_anon_read_clear_catalog` |
| `storage.objects` video guards | `pg_policies` by name | **`videos_bucket_select_guard`**: absent; **`app_authenticated_videos_bucket_read_v2`**: absent; present: **`app_public_bucket_read_v2`**, **`app_bucket_select_boundary_v2`** |
| Bucket `public` flags | `storage.buckets` | **`songs`**: true; **`videos`**: true |
| Signed video playback | Live E2E | **NOT_VERIFIED** this phase |

### 4.2 Post-deploy verification protocol (read-only + owner browser)

Execute **after** authorized Production deploy of probe fix.

| # | Check | Pass criteria |
|---|--------|----------------|
| 1 | **Project identity** | `GET /api/launch/status` or identity route shows same ref as `aehuszoadgqtbkxsliyy` (per existing identity endpoints; no secrets in logs) |
| 2 | **Deployed SHA** | Vercel Production deployment metadata = new commit (owner dashboard or GitHub Deployments) |
| 3 | **`platform_errors` SQL** | `select to_regclass('public.platform_errors') is not null` → still **false** until DB migration authorized |
| 4 | **Launch JSON** | `tables[]` entry `platform_errors`: **`ok: false`**, message contains `Missing table` **if** PostgREST surfaces error; **if still `ok: true`**, document as **UNRESOLVED** and rely on SQL + Phase 10E catalog script |
| 5 | **Overall launch `ok`** | Expected **`false`** until `platform_errors` migrated **or** removed from `REQUIRED_LAUNCH_TABLES` |
| 6 | **`public.videos` policies** | Unchanged vs §4.1 until **`202612141200`** authorized — confirm still `public_catalog_read` |
| 7 | **`storage.objects` policies** | Unchanged vs §4.1 — no `videos_bucket_select_guard` until DB migration |
| 8 | **Bucket flags** | `songs`/`videos` `public` unchanged until separate storage authorization |
| 9 | **Signed playback** | Owner: pick public **clear** catalog video → `POST /api/videos/{id}/playback` returns signed URL; playback works — regression guard |

**SQL templates (read-only, Production):**

```sql
-- Table authority
select to_regclass('public.platform_errors') is not null as platform_errors_exists;

-- Video metadata policies
select policyname, roles, cmd
from pg_policies
where schemaname = 'public' and tablename = 'videos'
order by policyname;

-- Storage policy names (video bundle)
select policyname
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
  and policyname in (
    'app_public_bucket_read_v2',
    'app_bucket_select_boundary_v2',
    'videos_bucket_select_guard',
    'app_authenticated_videos_bucket_read_v2'
  )
order by policyname;

-- Bucket privacy
select name, public from storage.buckets where name in ('songs', 'videos') order by name;
```

**Launch JSON extract (no auth):**

```bash
curl -sS 'https://www.digitalmusicdatabase.com/api/launch/status' \
  | node -e "const j=JSON.parse(require('fs').readFileSync(0,'utf8')); const t=(j.tables||[]).find(x=>x.name==='platform_errors'); console.log(JSON.stringify({ok:j.ok,platform_errors:t,checkedAt:j.checkedAt},null,2));"
```

---

## 5. Database remediation (prepared, not executed)

Per [10C](./phase-10c-production-database-remediation-plan.md) — **separate authorization** from app deploy:

| Item | Status |
|------|--------|
| `202612141200_video_catalog_rls_and_storage_guard.sql` | **Not applied** |
| `platform_errors` creation / `202606070003` | **Not applied** |
| Bucket `public` flag changes | **Not applied** |
| Blanket schema sync / `db push` | **Not prepared** |

---

## 6. Master audit touchpoint

[public-beta-readiness-master-audit.md](./public-beta-readiness-master-audit.md): narrow-tree **build PASS** on isolated `f2244cd` + probe; Production SQL/launch **baseline** recorded §4.1 (confirms false positive pre-deploy). Launch-blocking DB verdict **unchanged** until post-deploy probe behavior verified.

---

## Deployment authorization checklist

Owner must explicitly approve each item before Production app deploy:

- [ ] Deploy parent is **`f2244cd`**, not WIP `3b28842` or billing bundle.
- [ ] Commit contains **only**: `lib/launch-table-readiness.ts`, `lib/launch-table-readiness.test.mjs`, `app/api/launch/status/route.ts`.
- [ ] `npm run build` exit **0** on that commit tree (isolated worktree validated 2026-12-16).
- [ ] `node lib/launch-table-readiness.test.mjs` exit **0**.
- [ ] `npx tsc --noEmit` exit **0** on deploy tree.
- [ ] Rollback plan: redeploy prior Production SHA `f2244cd`.
- [ ] Post-deploy §4.2 probes scheduled (launch JSON + SQL catalog).
- [ ] Stakeholders informed overall launch `ok` may become **false** until `platform_errors` DB work.

---

## Database authorization checklist

**Separate** from app deploy — no action in Phase 10D:

- [ ] Owner authorizes Production DDL for `platform_errors` **or** product decision to remove from launch list.
- [ ] Owner authorizes Production apply of `202612141200` with policy backup.
- [ ] Owner authorizes bucket privacy alignment (`songs`/`videos`).
- [ ] Migration history repair planned — no naive `db push`.
- [ ] Post-apply [10C](./phase-10c-production-database-remediation-plan.md) §A.8 verification matrix.

---

## Verdict and next phase

| Stream | Status |
|--------|--------|
| Launch probe deploy package | **READY FOR AUTHORIZATION** on isolated `f2244cd` + 3-file delta; build and tests pass on narrow tree |
| Production DB remediation | **NOT READY** — unchanged from 10C |
| Post-deploy validation | **Phase 10E** (or 10D-continue): execute §4.2 after deploy; resolve PostgREST vs SQL if launch still false-green |

**No commit, push, or deploy performed in Phase 10D.**

---

## Related documents

- [phase-10c-production-database-remediation-plan.md](./phase-10c-production-database-remediation-plan.md)
- [phase-10b-deep-database-parity.md](./phase-10b-deep-database-parity.md)
- [staging-production-parity-audit.md](./staging-production-parity-audit.md)