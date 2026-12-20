# Phase 10O — Production video security migration final preflight (`202612141200`)

**Prepared (UTC):** 2026-12-16T18:00:00Z  
**Migration:** `supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql`  
**SHA256:** `38bb2e79aed34e2ea31a942cc7ed7e20e6c63c9261009d76b372c06885a01f40` (workspace = `origin/main` @ `32c1a6e`)  
**Production Supabase:** `aehuszoadgqtbkxsliyy`  
**Production app / deploy:** `32c1a6ea34ad80754d411454f86e30e5748933af` (GitHub Production – music-data-base, 2026-12-16T14:53:07Z)

**Baseline:** [phase-10g-production-video-security-migration-execution-plan.md](./phase-10g-production-video-security-migration-execution-plan.md), [phase-10h-production-execution-readiness.md](./phase-10h-production-execution-readiness.md)

**Prerequisites completed since 10G/10H:** [PR #25 / `32c1a6e`](./phase-10l-pr25-production-launch-verification.md); [`platform_errors` DDL](./phase-10m-platform-errors-production-execution-result.md); launch **60/60** Ready; [10N](./phase-10n-platform-errors-api-access-verification.md) API review **PASS** (Production E2E **NOT_VERIFIED** — does not block this DDL).

**Boundary:** Read-only SQL/HTTP. **No** apply, DDL/DML, buckets, policies, env, git deploy. **Google Play:** on hold.

---

## Final verdict: **READY FOR OWNER AUTHORIZATION**

Apply the **unchanged** file at checksum **`38bb2e79…`** on **`aehuszoadgqtbkxsliyy`** after explicit owner DDL sign-off. Embedded preflight matches Production **first-apply** state (2026-12-16). **Bucket `public` flags are not fixed** by this migration.

---

## 1. Repository and migration verification

### 1.1 SHAs

| Artifact | SHA / status |
|----------|----------------|
| `origin/main` | **`32c1a6ea34ad80754d411454f86e30e5748933af`** |
| Vercel Production deployment (GitHub) | **`32c1a6e`** @ 14:53:07Z |
| Migration `202612141200` on Production history | **`false`** |

### 1.2 Checksum

| Source | SHA256 |
|--------|--------|
| Workspace file | `38bb2e79aed34e2ea31a942cc7ed7e20e6c63c9261009d76b372c06885a01f40` |
| `git show 32c1a6e:…/202612141200_….sql` | **Identical** |

(10G did not record SHA256; content unchanged from reviewed migration text.)

### 1.3 Later migrations (repo)

| File | Relationship to `202612141200` |
|------|--------------------------------|
| `202612152030_reconcile_support_tickets_authenticated_access.sql` | **Independent** — support tickets only |
| No repo migration **supersedes** video bundle | **N/A** |

Production **must not** use naive full `db push` ([10B](./phase-10b-deep-database-parity.md)).

### 1.4 Embedded preflight (`DO $$`)

Aborts unless: `public.videos`, `storage.objects`, `videos.moderation_state`, `is_platform_admin(uuid)`, `storage_policy_is_platform_admin()`, and `public_catalog_read` **or** `videos_anon_read_clear_catalog`.

### 1.5 Policy / storage inventory (every change)

**`public.videos`**

| Policy | Operation |
|--------|-----------|
| `public_catalog_read` | **DROP** |
| `videos_anon_read_clear_catalog` | **DROP IF EXISTS** → **CREATE** (anon SELECT, `moderation_state = 'clear'`) |
| `videos_authenticated_read_catalog_and_own` | **DROP IF EXISTS** → **CREATE** (clear OR owner OR `is_platform_admin()`) |
| `owners_*`, `platform_admin_full_access` | **Unchanged** (comment) |

**`storage.objects`**

| Policy | Operation |
|--------|-----------|
| `videos_bucket_select_guard` | **DROP IF EXISTS** → **CREATE RESTRICTIVE** (videos: auth owner folder or storage admin) |
| `app_authenticated_videos_bucket_read_v2` | **DROP IF EXISTS** → **CREATE** (authenticated videos owner/admin) |
| `app_public_bucket_read_v2` | **DROP** → **CREATE** (**removes `videos`** from anon-capable list) |
| `app_bucket_select_boundary_v2` | **DROP** → **CREATE** (full rewrite; videos branch auth-only) |

**Helpers:** Uses existing `is_platform_admin()`, `storage_policy_is_platform_admin()` — **creates none**.

**Buckets / grants / tables:** **No** changes.

---

## 2. Production read-only preflight (2026-12-16)

### 2.1 Identity (HTTP)

`GET https://www.digitalmusicdatabase.com/api/launch/supabase-server-identity` → **`serverProjectRef`: `aehuszoadgqtbkxsliyy`**, `deploymentTier`: **production** — **PASS**

Launch: **`ok: true`**, **60/60** tables (incl. `platform_errors`) — **PASS**

### 2.2 Embedded preflight mirror (SQL)

| Check | Production | 10G baseline | Verdict |
|-------|------------|--------------|---------|
| `videos_table` | true | true | **PASS** |
| `storage_objects` | true | true | **PASS** |
| `moderation_state_col` | true | true | **PASS** |
| `is_platform_admin_fn` | true | true | **PASS** |
| `storage_admin_fn` | true | true | **PASS** |
| `videos_select_baseline` (`public_catalog_read`) | true | true | **PASS** |
| `migration_202612141200` | false | false | **PASS** (not applied) |
| `public.videos` row count | **0** | 0 | **PASS** |

### 2.3 `public.videos` policies (live)

| policyname | cmd | qual (summary) |
|------------|-----|----------------|
| `public_catalog_read` | SELECT | **`true`** (anon + authenticated) |
| `owners_*`, `platform_admin_full_access` | — | unchanged pattern |

**Absent:** `videos_anon_read_clear_catalog`, `videos_authenticated_read_catalog_and_own`

### 2.4 `storage.objects` (video bundle)

| policyname | Present | Notes |
|------------|---------|--------|
| `app_public_bucket_read_v2` | **Yes** | qual includes **`videos`** |
| `app_bucket_select_boundary_v2` | **Yes** | pre-migration text |
| `videos_bucket_select_guard` | **No** | |
| `app_authenticated_videos_bucket_read_v2` | **No** | |

### 2.5 Buckets (not changed by migration)

| Bucket | `public` |
|--------|----------|
| `videos` | **true** |
| `songs` | **true** |

### 2.6 App dependencies (static)

| Area | Files / routes |
|------|----------------|
| Signed playback | `POST /api/videos/[id]/playback`, `lib/video-playback-access.ts`, `lib/video-playback-staging-server.ts` |
| Moderation | `lib/moderation-status.mjs` — clear = public catalog |
| Upload paths | `app/api/video-upload/route.ts`, `lib/desktop-video-upload-runner.ts` — `{uid}/{filename}` |
| Private bucket mode | `lib/video-private-bucket-policy.ts` — Production ref locked |
| Repair | `app/api/videos/repair-urls/route.ts` — skips public repair when private mode |
| Storage cleanup | `app/api/platform/storage-cleanup/route.ts` |

---

## 3. Security impact (unchanged migration)

| Question | Expected after apply | Bucket flag caveat |
|----------|----------------------|--------------------|
| **Clear catalog metadata visible to anon** | **Yes** — `moderation_state = 'clear'` only | RLS only |
| **Draft/held/rejected visible to anon** | **No** — vs **`true`** today | **Improves** |
| **Owner/admin metadata** | **Preserved** — authenticated policy + existing ALL | **PASS** |
| **Storage RLS on `videos` objects** | Anon/non-owner auth **denied**; owner/admin **allowed** | **Improves** |
| **`app_public_bucket_read_v2`** | **`videos` removed** | Does **not** set `buckets.public = false` |
| **Signed playback (service role)** | **Should preserve** — server reads row, signs URL | **NOT_VERIFIED** until post-apply smoke |
| **Owner upload** | Owner insert policies **unchanged** | **Low risk** |
| **Repair public URL probes** | Private-bucket mode already limits | **Low risk** |

**Explicit:** `storage.buckets.public` **remains `true`** for `videos`/`songs`. HTTP `/object/public/…` behavior may still differ from staging until **Phase 10H §C** bucket workstream.

---

## 4. Test and rollback preparation (do not run mutating Production tests in 10O)

### 4.1 Pre-apply policy backup (run immediately before DDL; store offline)

```sql
select schemaname, tablename, policyname, permissive, roles::text, cmd, qual::text, with_check::text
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

**Critical rollback fields:** `public_catalog_read.qual` = **`true`**; `app_public_bucket_read_v2` includes **`videos`**.

### 4.2 Post-apply verification (read-only)

```sql
-- videos: new SELECT policies; no public_catalog_read
select policyname, cmd, roles::text from pg_policies
where schemaname = 'public' and tablename = 'videos' order by policyname;

-- storage bundle (expect 4 policies; public list without videos)
select policyname, permissive, cmd,
       qual::text like '%videos%' as mentions_videos
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
  and policyname in (
    'videos_bucket_select_guard',
    'app_authenticated_videos_bucket_read_v2',
    'app_public_bucket_read_v2',
    'app_bucket_select_boundary_v2'
  )
order by policyname;
-- Expect: app_public_bucket_read_v2 mentions_videos = false
```

### 4.3 Access test matrix (owner — after apply)

| ID | Actor | Surface | Case | Expected |
|----|-------|---------|------|----------|
| V1 | anon | PostgREST `videos` | SELECT all | Only **clear** rows |
| V2 | anon | PostgREST `videos` | pending row | **0 rows** |
| V3 | auth owner | `videos` | own non-clear row | **Visible** |
| V4 | auth other | `videos` | foreign pending | **Denied** |
| V5 | anon | Storage object `videos/` | foreign path | **Denied** (RLS) |
| V6 | owner | `POST …/playback` | clear catalog id | **200** + signed URL |
| V7 | anon | `POST …/playback` | clear id | **200** (no Bearer) |
| V8 | anon | `POST …/playback` | pending id | **404** |
| V9 | owner | upload flow | complete | **Success** |
| V10 | anon | HTTP Storage URL | known object path | **NOT_VERIFIED** until probe (bucket still **public**) |

**No POST uploads or DDL in 10O.**

### 4.4 Storage HTTP plan (post-apply, read-only probes)

- Document object path **without** publishing URLs in audit.
- Compare anon `GET` on `/storage/v1/object/public/videos/…` vs authenticated owner path — expect policy tightening; **public bucket flag** may still affect routes (**CONDITIONAL**).

### 4.5 Rollback

| Method | Risk |
|--------|------|
| Re-`CREATE` policies from §4.1 export | **Weakens** security — emergency only |
| Single transaction migration | Failed apply → **ROLLBACK** automatic |

**Do not** use `DROP TABLE` (N/A — policy-only). No automatic DROP in rollback plan.

### 4.6 Apply command (owner — not executed in 10O)

```bash
npx supabase db query --remote=aehuszoadgqtbkxsliyy --yes \
  -f supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql
```

**Migration history:** Same as [10M](./phase-10m-platform-errors-production-execution-result.md) — `db query -f` may leave `202612141200` **absent** in `schema_migrations`; repair later via `supabase migration repair 202612141200 --status applied` (**separate** owner ops).

---

## 5. Bucket privacy (10H order — revalidated)

| Step | Action |
|------|--------|
| **1** | Apply **`202612141200`** (RLS/storage policies) — this preflight |
| **2** | Post-verify §4.2–4.3 |
| **3** | Authorized `videos.public = false` |
| **4** | `/api/audio` + song URL matrix; then `songs.public = false` |
| **5** | CDN/HTTP deny probes |

**10O:** buckets **unchanged** (`videos`/`songs` **public: true**).

---

## 6. Acceptance checklist

| ID | Check | Verdict |
|----|-------|---------|
| O1 | `main` / Production @ `32c1a6e` | **PASS** |
| O2 | Migration checksum stable | **PASS** |
| O3 | Production preflight booleans | **PASS** |
| O4 | Identity `aehuszoadgqtbkxsliyy` | **PASS** |
| O5 | Launch gate (60/60) | **PASS** |
| O6 | First-apply baseline `public_catalog_read` | **PASS** |
| O7 | Security impact understood; buckets separate | **PASS** |
| O8 | Backup/verify/rollback documented | **PASS** |
| O9 | DDL executed in 10O | **PASS** (none) |
| O10 | Owner authorization to apply | **PENDING** |

---

## 7. Blockers after apply (remain)

| Item | Status |
|------|--------|
| Bucket privacy | **Not done** |
| `platform_errors` E2E | **NOT_VERIFIED** ([10N](./phase-10n-platform-errors-api-access-verification.md)) |
| Video playback Production smoke | **NOT_VERIFIED** (0 catalog rows today) |
| **Android public release** | **On hold** |

---

## Safety attestation

Read-only Production SQL and HTTPS; no writes. WIP preserved.

---

## Related

- [phase-10g-production-video-security-migration-execution-plan.md](./phase-10g-production-video-security-migration-execution-plan.md)  
- [phase-10h-production-execution-readiness.md](./phase-10h-production-execution-readiness.md)  
- [phase-10m-platform-errors-production-execution-result.md](./phase-10m-platform-errors-production-execution-result.md)