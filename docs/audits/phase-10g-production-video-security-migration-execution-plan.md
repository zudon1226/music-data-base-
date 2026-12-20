# Phase 10G — Production video security migration execution plan (preparation only)

**Prepared (UTC):** 2026-12-16T14:45:00Z  
**Production app SHA:** `b1fcb0628a73e5694a09c937a4a2fa15f7992db2` (`b1fcb06`)  
**Open correction (not deployed):** `0a4df8b` on [PR #25](https://github.com/zudon1226/music-data-base-/pull/25) — **owner merge required separately**  
**Production Supabase:** `aehuszoadgqtbkxsliyy`  
**Staging Supabase:** `jzlegcbotqfzevtczwhx` (reference only — **success not inferred from staging**)  
**Migration under review:** `supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql` (`version` **`202612141200`**)

**Method this phase:** Read-only SQL against Production + static migration analysis. **No** Production DDL/DML, **no** apply, **no** bucket visibility changes, **no** migration-history edits, **no** deploy/push/merge.

**Legend:** **PASS** | **FAIL** | **CONDITIONAL** | **BLOCKED** | **NOT_VERIFIED**

---

## Executive verdict

| Question | Verdict |
|----------|---------|
| Is `202612141200` aligned with **current Production catalog preconditions** (embedded `DO $$` block)? | **PASS** — all existence checks succeeded read-only on `aehuszoadgqtbkxsliyy` (2026-12-16) |
| Is it **safe to execute** the migration SQL on Production **without prerequisite schema repair**? | **CONDITIONALLY SAFE** — policy-only DDL; no table/bucket row changes; first-apply baseline (`public_catalog_read`) present; helpers and `moderation_state` present |
| Is the **controlled execution package authorized to run now**? | **BLOCKED** — requires explicit owner authorization, policy backup, and post-apply verification window; **PR #25** is a **separate** track (launch integrity, not migration preflight) |
| Does this migration alone achieve **full** Production video/storage parity with staging? | **NO** — `storage.buckets.public` remains **`true`** for `videos`/`songs` on Production; bucket privacy is **out of scope** for this file |

### Remaining prerequisites (exact)

1. **Owner authorization** — written go-ahead for Production policy DDL on `aehuszoadgqtbkxsliyy` only.  
2. **Policy backup** — export full `pg_policies` rows (see §7) for `public.videos` and affected `storage.objects` policies **before** any DDL.  
3. **Execution window** — single transaction apply; operator available for immediate read-only post-verify (§6).  
4. **[PR #25](https://github.com/zudon1226/music-data-base-/pull/25)** — merge and Vercel Production deploy to **`0a4df8b`** **by owner**; then re-run launch integrity vs SQL (`platform_errors` absent → expect **not Ready**). **Do not block migration on PR merge**, but **do not** treat launch as fixed until PR is deployed.  
5. **Optional follow-up (not part of `202612141200`):** set `videos`/`songs` bucket `public` to **`false`** under separate authorization; run Storage HTTP deny probes (§6.5).  
6. **Migration history** — Production `supabase_migrations.schema_migrations` row for `202612141200` is **`false`** today; after authorized apply, owner decides whether to record history via normal Supabase tooling (**separate** from this review; **not** edited in preparation phase).

---

## 1. Migration source — scope and references

**File:** `supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql`

| Aspect | Detail |
|--------|--------|
| Transaction | Single `begin` / `commit` |
| Data | **None** — no `INSERT`/`UPDATE`/`DELETE` on application tables |
| Tables | **None** — no `CREATE TABLE` / `ALTER TABLE` |
| Buckets | **None** — no `UPDATE storage.buckets`; comments reference `videos` bucket id in policies only |
| App alignment | `lib/video-playback-access.ts`, `POST /api/videos/[id]/playback`, `lib/video-private-bucket-policy.ts`; object paths `{auth.uid()}/{filename}` |

### 1.1 Embedded preflight (`DO $$` … `$$`) — aborts whole transaction if fail

| Check | Reference |
|-------|-----------|
| `public.videos` exists | `to_regclass` |
| `storage.objects` exists | `to_regclass` |
| `public.videos.moderation_state` column | `information_schema.columns` (expects prior `202610172000`) |
| `public.is_platform_admin(uuid)` | `to_regprocedure` |
| `public.storage_policy_is_platform_admin()` | `to_regprocedure` |
| Videos SELECT baseline | `pg_policies`: `public_catalog_read` **or** `videos_anon_read_clear_catalog` |

### 1.2 Production read-only preflight mirror (2026-12-16)

All mirrored checks returned **satisfied** on `aehuszoadgqtbkxsliyy` (same project as live app `serverProjectRef`).

---

## 2. Exhaustive DDL inventory (DROP / CREATE)

### 2.1 `public.videos`

| Policy | Operation | Roles | Effect |
|--------|-----------|-------|--------|
| `public_catalog_read` | **DROP** | — | Removes unrestricted SELECT (`qual: true` on Production today) |
| `videos_anon_read_clear_catalog` | **DROP** (if exists) → **CREATE** | `anon` | SELECT only where `moderation_state = 'clear'` |
| `videos_authenticated_read_catalog_and_own` | **DROP** (if exists) → **CREATE** | `authenticated` | SELECT where clear **or** `user_id = auth.uid()` **or** `is_platform_admin()` |
| `owners_insert` / `owners_update` / `owners_delete` | **Unchanged** | authenticated | Upload lifecycle |
| `platform_admin_full_access` | **Unchanged** | authenticated | ALL |

### 2.2 `storage.objects`

| Policy | Operation | Permissive | Roles | Effect |
|--------|-----------|------------|-------|--------|
| `videos_bucket_select_guard` | **DROP** → **CREATE** | **RESTRICTIVE** | anon, authenticated | Deny `videos` bucket SELECT unless authenticated owner folder or `storage_policy_is_platform_admin()` |
| `app_authenticated_videos_bucket_read_v2` | **DROP** → **CREATE** | PERMISSIVE | authenticated | Explicit `videos` reads for owner path or admin |
| `app_public_bucket_read_v2` | **DROP** → **CREATE** | PERMISSIVE | anon, authenticated | Bucket list **removes `videos`**; allows `songs`, `covers`, `albums`, `producer-beats`, `ringtone-previews` only |
| `app_bucket_select_boundary_v2` | **DROP** → **CREATE** | **RESTRICTIVE** | anon, authenticated | Full rewrite; `videos` branch only for authenticated owner/admin |

**Not modified by this file:** upload/update/delete storage policies, other buckets’ unrelated policies, RLS enable flags, grants.

---

## 3. Production starting state vs migration expectations

Evidence: read-only queries on **`aehuszoadgqtbkxsliyy`** (2026-12-16), consistent with [10F](./phase-10f-production-video-storage-readiness-preflight.md).

| Artifact | Production today | Migration expects (first apply) | Match |
|----------|------------------|----------------------------------|-------|
| `public.videos` RLS enabled | **true** | Table exists | **PASS** |
| `public_catalog_read` on `videos` | **Present**; `qual` **true** | Present **or** re-apply path | **PASS** (first apply) |
| `videos_anon_read_clear_catalog` | **Absent** | Created by migration | **PASS** |
| `videos.moderation_state` | **Present** | Required | **PASS** |
| `is_platform_admin(uuid)` | **Present** | Required | **PASS** |
| `storage_policy_is_platform_admin()` | **Present** | Required | **PASS** |
| `videos_bucket_select_guard` | **Absent** | Created | **PASS** |
| `app_authenticated_videos_bucket_read_v2` | **Absent** | Created | **PASS** |
| `app_public_bucket_read_v2` includes `videos` | **Yes** (qual prefix lists `videos`) | Replaced without `videos` | **PASS** (intentional change) |
| `app_bucket_select_boundary_v2` | Present (pre-migration text) | Replaced | **PASS** |
| `storage.buckets` `videos` / `songs` `.public` | **`true`** | **Not touched** | **OUT OF SCOPE** — residual exposure until separate bucket hardening |
| `schema_migrations` `202612141200` | **`false`** | Not written by SQL file | **DIFFERENT** — ops recording separate |
| Row count `public.videos` | **`0` rows** (all states) | N/A | **Low immediate data impact**; policies still govern **future** rows |

**Staging comparison:** Staging already has post-migration policy names and `202612141200` history **`true`**. Production is on the **intended first-apply** path. Staging behavior is **not** used as proof of Production outcome.

---

## 4. Access and behavior impact

### 4.1 Signed playback (`POST /api/videos/[id]/playback`)

| Aspect | Impact |
|--------|--------|
| Server metadata read | Service role / server client **bypasses** `public.videos` RLS — **no change** to signing path |
| `evaluateVideoSignedPlaybackAccess` | Clear catalog: public mode without Bearer; non-clear: owner/admin + Bearer — **unchanged in app** |
| `createSignedUrl` on `videos` bucket | Uses credentials with storage access — **expected LOW break risk** for clear-catalog smoke after apply |
| Production today | Weak DB/Storage anon paths; signing route returned **404** for random id ([10F](./phase-10f-production-video-storage-readiness-preflight.md) §3.5) |

### 4.2 Clear-catalog access

| Actor | Before | After (expected) |
|-------|--------|------------------|
| **anon** | All video rows visible via `public_catalog_read` | Only `moderation_state = 'clear'` |
| **authenticated** | All rows via same policy | Clear **or** own rows **or** platform admin |
| **UI lists** | Could over-fetch pending/rejected metadata | Must rely on server filters or authenticated paths |

### 4.3 Owner access

| Action | Impact |
|--------|--------|
| INSERT/UPDATE/DELETE own videos | **Unchanged** policies |
| SELECT own non-clear rows | **Improves** — explicit authenticated policy vs open catalog |
| Storage read own folder | **Enabled** via new permissive + restrictive pair |

### 4.4 Platform admin

| Action | Impact |
|--------|--------|
| `platform_admin_full_access` on `videos` | **Unchanged** |
| Storage admin reads on `videos` | **Explicit** in new policies via `storage_policy_is_platform_admin()` |

### 4.5 Anonymous / direct Storage HTTP

| Vector | Before | After (expected) |
|--------|--------|------------------|
| PostgREST `videos` scrape | **Wide open** | **Restricted** to clear rows for anon |
| RLS on `storage.objects` for `videos` | Anon allowed via `app_public_bucket_read_v2` | Anon denied for `videos` object SELECT (guard + boundary + narrowed public list) |
| Public bucket flag `videos.public = true` | May still affect CDN/public URL semantics | **NOT_VERIFIED** — migration does **not** flip flag; owner may need `public: false` for full staging parity |

### 4.6 Songs bucket

`app_public_bucket_read_v2` still includes **`songs`** after migration — Production `songs` bucket remains **`public: true`**. **No change** to songs policy list beyond shared `app_bucket_select_boundary_v2` rewrite (same bucket ids in boundary as migration file).

---

## 5. Preflight SQL (read-only — run before authorized apply)

**CLI pattern (document only — do not run apply in preparation phase):**

```bash
cd /path/to/repo
npx supabase db query --remote=aehuszoadgqtbkxsliyy --read-only @phase-10g-preflight.sql
```

**`phase-10g-preflight.sql` (read-only checks):**

```sql
-- 1) Mirror migration DO block (read-only SELECT form)
select
  to_regclass('public.videos') is not null as videos_table,
  to_regclass('storage.objects') is not null as storage_objects,
  exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'videos' and column_name = 'moderation_state'
  ) as moderation_state_col,
  to_regprocedure('public.is_platform_admin(uuid)') is not null as is_platform_admin_fn,
  to_regprocedure('public.storage_policy_is_platform_admin()') is not null as storage_admin_fn,
  exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'videos'
      and policyname in ('public_catalog_read', 'videos_anon_read_clear_catalog')
  ) as videos_select_baseline;

-- 2) Migration not already recorded (informational)
select exists (
  select 1 from supabase_migrations.schema_migrations where version = '202612141200'
) as migration_history_present;

-- 3) Data exposure snapshot (no PII)
select coalesce(moderation_state, '(null)') as moderation_state, count(*)::int as row_count
from public.videos group by 1 order by 1;

-- 4) Bucket flags (unchanged by migration but affect HTTP semantics)
select id, public from storage.buckets where id in ('videos', 'songs') order by id;

-- 5) Policies scheduled for replacement (names only)
select schemaname, tablename, policyname, cmd, permissive, roles::text
from pg_policies
where (schemaname = 'public' and tablename = 'videos')
   or (schemaname = 'storage' and tablename = 'objects'
       and policyname in (
         'public_catalog_read',
         'videos_anon_read_clear_catalog',
         'videos_authenticated_read_catalog_and_own',
         'videos_bucket_select_guard',
         'app_authenticated_videos_bucket_read_v2',
         'app_public_bucket_read_v2',
         'app_bucket_select_boundary_v2'
       ))
order by schemaname, tablename, policyname;
```

**Expected pre-apply outcomes (Production 2026-12-16 baseline):**

| Result | Expected |
|--------|----------|
| `videos_table` … `videos_select_baseline` | all **`true`** |
| `migration_history_present` | **`false`** |
| `public.videos` counts | **`0` rows** (observed); re-run before apply if catalog may have changed |
| `videos.public` / `songs.public` | **`true`** / **`true`** |
| `public_catalog_read` present; guard policies **absent** | **PASS** first-apply |

---

## 6. Post-migration verification SQL (read-only — after authorized apply only)

```sql
-- A) Target policy bundle present
select policyname, cmd, roles::text
from pg_policies
where schemaname = 'public' and tablename = 'videos'
order by policyname;
-- Expect: videos_anon_read_clear_catalog, videos_authenticated_read_catalog_and_own,
--         owners_*, platform_admin_full_access; NO public_catalog_read

-- B) Storage video bundle
select policyname, permissive, roles::text, cmd
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
  and policyname in (
    'videos_bucket_select_guard',
    'app_authenticated_videos_bucket_read_v2',
    'app_public_bucket_read_v2',
    'app_bucket_select_boundary_v2'
  )
order by policyname;
-- Expect: all four present; app_public_bucket_read_v2 qual must NOT contain 'videos'

-- C) Confirm videos removed from app_public_bucket_read_v2
select policyname, qual::text like '%videos%' as still_mentions_videos
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
  and policyname = 'app_public_bucket_read_v2';
-- Expect: still_mentions_videos = false

-- D) Optional anon simulation (run only with anon key in controlled harness — NOT in this doc's execution)
-- Use scripts/verify-staging-video-storage-security-gate.mjs pattern against Production only when owner authorizes HTTP probes.
```

### 6.1 Application smoke (after apply — owner browser / curl)

| Step | Command / action | Expected |
|------|------------------|----------|
| Identity | `GET https://www.digitalmusicdatabase.com/api/launch/supabase-server-identity` | `serverProjectRef` = `aehuszoadgqtbkxsliyy` |
| Deny | `POST https://www.digitalmusicdatabase.com/api/videos/{random-uuid}/playback` | **404** `NOT_FOUND` (no URL leak) |
| Clear catalog | `POST …/playback` with known **clear** published video id | **200** + short-lived signed URL ( **NOT_VERIFIED** until row exists — Production had **0** videos 2026-12-16) |
| Owner pending | Owner session: non-clear own row metadata via API | **Visible** to owner; **not** to anon |

### 6.2 Launch integrity (separate from migration — after PR #25 deploy)

| Step | Expected when `0a4df8b` live and `platform_errors` still missing |
|------|---------------------------------------------------------------------|
| `GET /api/launch/status` | `platform_errors.ok` **false**; overall `ok` **false** |
| SQL | `to_regclass('public.platform_errors')` **null** |

Re-run **after** owner merges PR #25 and Production deploys — **not** inferred from Preview (staging Supabase).

### 6.3 Local repo verifiers (operator machine — not Production proof)

| Command | Purpose |
|---------|---------|
| `node lib/video-playback-access.test.mjs` | Signed playback access matrix |
| `node lib/video-private-bucket-policy.test.mjs` | Private bucket contract |
| `node scripts/verify-video-playback-regression.mjs` | Regression gate (project from env) |

### 6.4 Migration history (optional ops — not executed in 10G)

If owner uses Supabase CLI migration apply, history may be recorded automatically. If SQL is pasted in dashboard, history may remain **absent** until repair — **do not** infer apply success from history alone; use §6 policy queries.

### 6.5 Storage HTTP deny probe (**NOT_VERIFIED**)

Documented expected outcome: anon `GET` Storage object URL under `videos/` → **401/403** after policies apply. **Bucket `public: true`** may still affect public URL routes — treat as **CONDITIONAL** until HTTP proof on Production.

---

## 7. Backup and recovery

### 7.1 Required backup before DDL

Export **full** policy definitions (not only names):

```sql
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where (schemaname = 'public' and tablename = 'videos')
   or (schemaname = 'storage' and tablename = 'objects'
       and policyname in (
         'public_catalog_read',
         'app_public_bucket_read_v2',
         'app_bucket_select_boundary_v2'
       ))
order by 1, 2, 3;
```

Store result in owner-controlled secure storage (ticket / password manager / internal doc — **no secrets in git**).

**Production `public_catalog_read` qual (2026-12-16):** `true` (unrestricted SELECT).

**Production `app_public_bucket_read_v2` qual (prefix):** includes **`videos`** in bucket array ([10F](./phase-10f-production-video-storage-readiness-preflight.md) §3.2).

### 7.2 Rollback / recovery assessment

| Scenario | Assessment |
|----------|------------|
| Transaction fails mid-file | `ROLLBACK` — no partial apply (single transaction) |
| Policies wrong but app up | Restore from §7.1 dump: `DROP` new policies, `CREATE` policies from saved `qual`/`with_check` text — **weakens security** |
| Playback regression | Roll back storage/video SELECT policies first; keep owner insert policies unless corrupted |
| Migration history drift | History row absence does **not** auto-rollback DDL; use policy restore |

**Rollback SQL template (manual — fill from backup dump):**

```sql
begin;
-- Drop post-migration video catalog policies
drop policy if exists videos_anon_read_clear_catalog on public.videos;
drop policy if exists videos_authenticated_read_catalog_and_own on public.videos;
drop policy if exists videos_bucket_select_guard on storage.objects;
drop policy if exists app_authenticated_videos_bucket_read_v2 on storage.objects;

-- Recreate pre-apply policies from backup (example placeholders — MUST use exported qual text)
-- create policy public_catalog_read on public.videos ... ;
-- create policy app_public_bucket_read_v2 on storage.objects ... ;
-- create policy app_bucket_select_boundary_v2 on storage.objects ... ;
commit;
```

**Recovery checks after rollback:** `POST …/playback` smoke; re-run §5 preflight queries.

---

## 8. Documented apply commands (DO NOT EXECUTE in Phase 10G)

Owner executes **only after** §5 **PASS** and §7 backup.

### Option A — Supabase SQL editor (single paste)

1. Open Supabase Dashboard → project **`aehuszoadgqtbkxsliyy`** → SQL.  
2. Paste entire file `supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql`.  
3. Run once.  
4. **Expected:** success message; no exception from `DO $$` preflight.  
5. **Expected failure modes:** missing helper/column → exception + full rollback; missing baseline policy → exception.

### Option B — CLI linked migrate (if project link authorized)

```bash
cd /path/to/repo-at-deployed-sha
npx supabase link --project-ref aehuszoadgqtbkxsliyy   # owner credentials
npx supabase db push --include-all                       # CAUTION: includes other pending migrations — 10B warns against naive push
```

**Recommendation:** Prefer **Option A** (single known file) unless owner confirms migration tail parity ([10B](./phase-10b-deep-database-parity.md) §1).

### Option C — `psql` with service connection string

```bash
psql "$PRODUCTION_DB_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql
```

**Expected outcome:** `COMMIT`; §6 queries show new policy names; `public_catalog_read` absent.

---

## 9. Safety classification summary

| Dimension | Classification |
|-----------|----------------|
| Schema prerequisite reconciliation | **Not required** for embedded preflight items on 2026-12-16 evidence |
| Data loss risk | **None** (policy-only) |
| Availability risk | **Low** — video catalog empty; playback uses server signing |
| Security regression risk on rollback | **High** — rollback restores open catalog |
| Launch probe / `platform_errors` | **Unchanged** by this migration — address via PR #25 + separate DDL ([10C](./phase-10c-production-database-remediation-plan.md) §B) |
| Full staging parity | **BLOCKED** until bucket `public` flags and HTTP probes addressed |

---

## 10. Phase 10G preparation attestation

- Read-only Production SQL executed for preflight mirror, policy names, bucket flags, migration history, and `videos` row counts.  
- Migration file read in full; inventory matches [10C](./phase-10c-production-database-remediation-plan.md) §A.2.  
- **No** DDL/DML, **no** apply, **no** bucket changes, **no** history edits, **no** deploy/merge/push.  
- WIP in working tree **untouched** by this documentation-only deliverable.

**Prepared by:** Phase 10G agent review  
**Next owner sequence:** Merge **PR #25** → verify launch on **`0a4df8b`** → authorize **`202612141200`** apply using §7–§8 → §6 post-verify → optional bucket privacy + HTTP probes.

---

## Related

- [phase-10f-production-video-storage-readiness-preflight.md](./phase-10f-production-video-storage-readiness-preflight.md)  
- [phase-10c-production-database-remediation-plan.md](./phase-10c-production-database-remediation-plan.md) §A  
- [phase-10e-c-launch-probe-correction.md](./phase-10e-c-launch-probe-correction.md)  
- [staging-production-parity-audit.md](./staging-production-parity-audit.md)  
- [public-beta-readiness-master-audit.md](./public-beta-readiness-master-audit.md)