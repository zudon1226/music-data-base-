# Phase 10I — Production launch-integrity gate closure

**Prepared (UTC):** 2026-12-16T14:42:00Z  
**Production URL:** https://www.digitalmusicdatabase.com  
**Production Supabase:** `aehuszoadgqtbkxsliyy`  
**Continues:** [phase-10h-production-execution-readiness.md](./phase-10h-production-execution-readiness.md), [phase-10g-production-video-security-migration-execution-plan.md](./phase-10g-production-video-security-migration-execution-plan.md)

**Objective:** Close the **PR #25** launch-probe correction and establish **reliable Production readiness evidence** before any video security migration.

**Method:** GitHub PR inspection; Production read-only HTTP + SQL. **No** merge, push, deploy, DDL/DML, bucket/RLS changes, or env edits.

**Legend (acceptance):** **PASS** | **FAIL** | **BLOCKED** | **NOT_VERIFIED**

**Google Play:** **on hold** (unchanged).

---

## Gate verdict (this phase)

| Gate | Verdict | Reason |
|------|---------|--------|
| **Launch-integrity gate closure** | **BLOCKED** | [PR #25](https://github.com/zudon1226/music-data-base-/pull/25) still **OPEN**; Production still **`b1fcb06`**; launch reports **`platform_errors` Ready** while SQL shows table **absent** |
| **Production readiness for DB migration** | **BLOCKED** | Launch probe must **fail closed** on Production (**post-merge** evidence pending); migration preflight unchanged **PASS** ([§5](#5-phase-10g10h-migration-preflight-reconfirm)) |

---

## 1. PR #25 inspection

| Check | Evidence (2026-12-16) | Verdict |
|-------|------------------------|---------|
| PR state | **`OPEN`** | **PASS** (inspection) |
| Mergeable | **`MERGEABLE`**, `mergeStateStatus`: **`CLEAN`** | **PASS** |
| Files in PR | **Only** `lib/launch-table-readiness.ts`, `lib/launch-table-readiness.test.mjs` | **PASS** |
| Expected fix commit | Single commit **`0a4df8b9a92ff4e3228c513d3f7d832745b2187a`** (`0a4df8b`) on `fix/launch-probe-readiness-10e` | **PASS** |
| Agent merged / pushed / bypassed controls | **No** | **PASS** (restriction compliance) |

**PR URL:** https://github.com/zudon1226/music-data-base-/pull/25  
**Title:** `fix(launch): probe missing tables with limit(1) select`  
**Diff:** +15 / −11 lines — replaces PostgREST **HEAD + count** probe with `.select("id").limit(1)` so missing relations surface **PGRST205** and `classifyLaunchTableProbe` fails closed.

**`origin/main` tip (pre-merge):** `b1fcb0628a73e5694a09c937a4a2fa15f7992db2` (`b1fcb06`) — includes `classifyLaunchTableProbe` + `probeLaunchTable` using **HEAD/count** (false-positive path on Production for `platform_errors`).

### 1.1 Exact owner merge instructions

1. Open **https://github.com/zudon1226/music-data-base-/pull/25** (base: **`main`**, head: **`fix/launch-probe-readiness-10e`**).
2. Confirm the **Files changed** tab shows **exactly two** files: `lib/launch-table-readiness.ts`, `lib/launch-table-readiness.test.mjs`.
3. Confirm the commit message references **limit(1) select** and **HEAD** probe issue; tip commit should be **`0a4df8b`** (full SHA above).
4. Complete your normal review (CI / policy if required).
5. Click **Merge pull request** (squash or merge commit per repo convention — **owner only**).
6. Do **not** use Preview deployment or staging Supabase results as Production sign-off.
7. Wait for **Vercel Production** (not Preview) to reach **Ready** for project **music-data-base**.
8. Run [§2 Post-merge verification](#2-post-merge-verification-owner--after-merge) on **`www.digitalmusicdatabase.com` only**.

---

## 2. Post-merge verification (owner — after merge)

**Agent did not run post-merge acceptance** — PR was still **OPEN** at document time. Rows below use **Current Production @ `b1fcb06`** where noted.

| # | Acceptance check | Current @ `b1fcb06` (2026-12-16) | Post-merge expected | Verdict (this phase) |
|---|------------------|-----------------------------------|---------------------|----------------------|
| 2.1 | **`main` contains merged correction** (merge or squash commit including `0a4df8b` diff) | `origin/main` = **`b1fcb06`** only | Tip **`0a4df8b`** or equivalent merge commit | **NOT_VERIFIED** (merge pending) |
| 2.2 | **GitHub Production deployment SHA** matches merged code | **`b1fcb06`** (`Production – music-data-base`, 2026-12-16T13:45:34Z) | SHA prefix **`0a4df8b`** (or merge commit containing same diff) | **NOT_VERIFIED** (merge pending) |
| 2.3 | **Vercel Production deployment Ready** | Prior Ready @ **`b1fcb06`** ([10H](./phase-10h-production-execution-readiness.md)) | New deployment **Ready** after merge | **NOT_VERIFIED** (merge pending) |
| 2.4 | **Production app runs correction** (`probeLaunchTable` uses **limit(1)**, not HEAD/count) | Live launch still **false positive** → consistent with **HEAD** probe @ **`b1fcb06`** | `platform_errors` probe fails when table missing | **FAIL** (today) / **NOT_VERIFIED** (post-merge) |
| 2.5 | **`GET /api/launch/supabase-server-identity`** → `serverProjectRef` | **`aehuszoadgqtbkxsliyy`**, `deploymentTier`: **production** | Same | **PASS** |
| 2.6 | **SQL** `to_regclass('public.platform_errors')` | **false** (absent) | **false** until separate DDL authorized | **PASS** (catalog fact) |
| 2.7 | **`GET /api/launch/status`** overall `ok` | **`true`** | **`false`** while required table missing | **FAIL** (today) |
| 2.8 | **`platform_errors` launch row** | **`ok: true`**, **`message: "Ready"`** | **`ok: false`**, message references missing table / **PGRST205** / schema cache | **FAIL** (today) |
| 2.9 | **Preview / staging used as Production proof** | Not used in this audit | Must remain **unused** | **PASS** (process) |

**Sample Production launch (2026-12-16T14:37:36Z):** `ok: true`, `platform_errors`: Ready, `failingCount: 0`.

### 2.1 Post-merge commands (owner copy-paste)

```bash
# Production deployment SHA (GitHub)
gh api repos/zudon1226/music-data-base-/deployments \
  --jq '[.[] | select(.environment | test("Production"))][0] | {sha, created_at, environment}'

# Identity + launch (Production host only)
curl -sS https://www.digitalmusicdatabase.com/api/launch/supabase-server-identity
curl -sS https://www.digitalmusicdatabase.com/api/launch/status | \
  node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{const j=JSON.parse(d);const pe=j.tables?.find(t=>t.name==='platform_errors');console.log({ok:j.ok,platform_errors:pe});});"

# SQL catalog (read-only)
npx supabase db query --remote=aehuszoadgqtbkxsliyy --read-only \
  "select to_regclass('public.platform_errors') is not null as platform_errors_table;"
```

**Launch-integrity gate acceptance (post-merge):** **PASS** only when **2.1–2.4**, **2.7**, and **2.8** all match **post-merge expected** while **2.6** remains **false** (honest “not ready” without hiding missing table).

---

## 3. `platform_errors` diagnosis (no DDL / no launch-list edits)

### 3.1 Repository source

| Artifact | Location |
|----------|----------|
| DDL migration | `supabase/migrations/202606070003_create_platform_errors.sql` |
| Launch requirement | `lib/launch-readiness.ts` → `REQUIRED_LAUNCH_TABLES` includes **`"platform_errors"`** (line 38) |
| Runtime consumers | `lib/platform-error-reporting.ts`, `app/api/platform/errors/route.ts` (returns `setupRequired: true` when table missing), `lib/platform-control-center-service.ts`, `lib/account-deletion-service.ts`, `scripts/verify-public-beta-monitoring.mjs` |

**Table design (migration):** `public.platform_errors` with RLS — users read/insert/update **own** rows; categories constrained enum; indexes on `user_id`, `category`, `status`, `created_at`.

### 3.2 Production vs staging vs repo (read-only)

| Signal | Production `aehuszoadgqtbkxsliyy` | Staging `jzlegcbotqfzevtczwhx` |
|--------|----------------------------------|-------------------------------|
| `to_regclass('public.platform_errors')` | **false** | **true** |
| `schema_migrations` **`202606070003`** | **false** | **true** |
| Total `schema_migrations` rows | **14** (legacy tail) | **113** (fuller path) |

### 3.3 Classification

| Hypothesis | Verdict | Evidence |
|------------|---------|----------|
| **Intentionally absent** on Production | **FAIL** | Repo lists table in **REQUIRED_LAUNCH_TABLES**; app API documents **“Run the platform_errors migration”**; staging has table |
| **Missing due to migration drift** | **PASS** | Production never recorded/applied **`202606070003`**; 14-row history vs repo/staging tail ([10C](./phase-10c-production-database-remediation-plan.md) §B, [10B](./phase-10b-deep-database-parity.md)) |
| **Needs separately designed migration** | **FAIL** | Existing repo migration is sufficient blueprint; apply is **authorization/history** problem, not greenfield schema design |

**Operational impact today:** Client error persistence and admin monitoring queues that read `platform_errors` degrade gracefully (`setupRequired` / empty) but **launch JSON falsely claims Ready** @ **`b1fcb06`**.

### 3.4 Safest remediation options (owner decision — not executed in 10I)

| Option | What | Pros | Risks / notes | Agent recommendation |
|--------|------|------|---------------|----------------------|
| **A — Launch honesty first** | Merge **PR #25** only | Stops false **Ready**; no DB risk; aligns JSON with SQL | Overall launch **`ok: false`** until table exists or list changes | **Do first** (this gate) |
| **B — Apply repo DDL on Production** | Owner-authorized run of **`202606070003_create_platform_errors.sql`** on `aehuszoadgqtbkxsliyy` (+ optional history record) | Restores monitoring/support surface; staging-proven | Production DDL window; RLS review; 14-row history discipline | **After A** if product wants persistence |
| **C — Remove from required launch tables** | Code change to `REQUIRED_LAUNCH_TABLES` | Launch could pass without table | Hides ops gap; contradicts public-beta monitoring intent | **Not recommended** without explicit product waiver |
| **D — Naive `db push`** | Full tail push | — | **High** — tail mismatch (`202612141200`, etc.) | **Avoid** ([10B](./phase-10b-deep-database-parity.md)) |

**10I did not:** create the table, edit launch requirements, or merge PR #25.

---

## 4. Relationship to video migration (`202612141200`)

| Track | Dependency |
|-------|------------|
| **PR #25 / launch integrity** | **Should complete first** for trustworthy Production readiness JSON before security migration sign-off ([10H](./phase-10h-production-execution-readiness.md) recommended order) |
| **`202612141200`** | **Independent** DDL; does not create `platform_errors` ([10G](./phase-10g-production-video-security-migration-execution-plan.md)) |
| **Overall public-beta “green” launch** | **BLOCKED** until **either** Option **B** **or** explicit waiver on **C** — even after PR #25, launch will report **not ready** while table missing (**correct** behavior) |

---

## 5. Phase 10G/10H migration preflight reconfirm

Read-only on **`aehuszoadgqtbkxsliyy`** (2026-12-16, Phase 10I):

| Preflight signal | Value | vs 10G/10H |
|------------------|-------|------------|
| `videos_table` | **true** | Unchanged |
| `storage.objects` | **true** | Unchanged |
| `videos.moderation_state` | **true** | Unchanged |
| `is_platform_admin(uuid)` | **true** | Unchanged |
| `storage_policy_is_platform_admin()` | **true** | Unchanged |
| Videos SELECT baseline (`public_catalog_read` or replacement) | **true** (`public_catalog_read` present) | Unchanged |
| `migration_202612141200` | **false** | Unchanged |
| `public.videos` row count | **0** | Unchanged |

**Migration preflight verdict:** **PASS** (still **CONDITIONALLY SAFE** to apply per [10G](./phase-10g-production-video-security-migration-execution-plan.md); **authorized execution remains BLOCKED**).

---

## 6. Master acceptance matrix (explicit)

| ID | Check | Verdict |
|----|-------|---------|
| **PR-1** | PR #25 open & mergeable | **PASS** |
| **PR-2** | Only launch-table-readiness + test in PR | **PASS** |
| **PR-3** | Fix commit `0a4df8b` on PR branch | **PASS** |
| **PR-4** | Owner merge instructions documented | **PASS** |
| **PR-5** | No agent merge/push/deploy | **PASS** |
| **POST-1** | `main` at merged correction SHA | **NOT_VERIFIED** |
| **POST-2** | Vercel Production Ready @ merged SHA | **NOT_VERIFIED** |
| **POST-3** | Production runs limit(1) probe | **FAIL** (still `b1fcb06`) |
| **POST-4** | Production identity `aehuszoadgqtbkxsliyy` | **PASS** |
| **POST-5** | SQL: `platform_errors` existence | **PASS** (confirmed **absent**) |
| **POST-6** | Launch `ok: false` when table missing | **FAIL** (still `ok: true`) |
| **POST-7** | `platform_errors` not Ready when table missing | **FAIL** (still Ready) |
| **POST-8** | No Preview/staging as Production proof | **PASS** |
| **DB-1** | `platform_errors` drift diagnosis documented | **PASS** |
| **DB-2** | Remediation options without DDL this phase | **PASS** |
| **MIG-1** | `202612141200` preflight current | **PASS** |
| **GATE** | Launch-integrity gate closed | **BLOCKED** |
| **PLAY** | Google Play publication | **BLOCKED** (on hold) |

---

## 7. Owner decisions required

1. **Merge PR #25** using [§1.1](#11-exact-owner-merge-instructions).
2. **Re-run [§2](#2-post-merge-verification-owner--after-merge)** until **POST-1–3**, **POST-6–7** reach expected post-merge outcomes.
3. **`platform_errors`:** choose **Option B** (authorized `202606070003` apply) **or** document explicit waiver if deferring persistence (Option C only with product sign-off).
4. **Then** authorize **`202612141200`** per [10H](./phase-10h-production-execution-readiness.md) §B.8 (separate DDL authorization).

---

## Safety attestation

Read-only Production SQL/HTTP; GitHub PR read; no DDL/DML, migration apply, bucket/RLS changes, merge, push, deploy, or credentials in this report. Unrelated WIP preserved.

---

## Related

- [phase-10h-production-execution-readiness.md](./phase-10h-production-execution-readiness.md)  
- [phase-10e-c-launch-probe-correction.md](./phase-10e-c-launch-probe-correction.md)  
- [phase-10c-production-database-remediation-plan.md](./phase-10c-production-database-remediation-plan.md) §B  
- [public-beta-readiness-master-audit.md](./public-beta-readiness-master-audit.md)