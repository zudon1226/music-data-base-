# Phase 10H — PR #25 closure and Production migration execution readiness

**Prepared (UTC):** 2026-12-16T14:40:00Z  
**Continues:** [phase-10g-production-video-security-migration-execution-plan.md](./phase-10g-production-video-security-migration-execution-plan.md)  
**Production Supabase:** `aehuszoadgqtbkxsliyy`  
**Staging Supabase:** `jzlegcbotqfzevtczwhx` (reference only — **not** Production evidence)

**Method:** Read-only Production HTTP + SQL; GitHub PR inspection; static repo analysis. **No** merge, push, deploy, DDL/DML, bucket or policy changes.

**Legend:** **PASS** | **FAIL** | **BLOCKED** | **READY** | **NOT_VERIFIED**

---

## Executive summary

| Track | Status |
|-------|--------|
| **Part A — PR #25** | **OPEN** / **MERGEABLE** — agent did **not** merge; owner merge checklist **READY** |
| **Part A — Post-merge Production verification** | **NOT RUN** (PR still open); **baseline captured** @ **`b1fcb06`** |
| **Part B — Migration `202612141200`** | Catalog **unchanged** vs 10G; preflight **PASS**; policy backup **captured**; execution checklist **READY**; apply **BLOCKED** (owner auth) |
| **Part C — Bucket privacy (`songs` / `videos`)** | Plan **prepared**; **no** bucket changes this phase |

**Google Play:** remains **on hold**.

---

## Part A — PR #25 (launch probe correction)

### A.1 Inspection (2026-12-16)

| Field | Value |
|-------|--------|
| URL | https://github.com/zudon1226/music-data-base-/pull/25 |
| Title | `fix(launch): probe missing tables with limit(1) select` |
| State | **`OPEN`** |
| Base | `main` |
| Head | `fix/launch-probe-readiness-10e` |
| Mergeable | **`MERGEABLE`** |
| `mergeStateStatus` | **`CLEAN`** |
| Commits on PR | **1** — `0a4df8b9a92ff4e3228c513d3f7d832745b2187a` (`0a4df8b`) |
| Files changed | **2** — `lib/launch-table-readiness.ts`, `lib/launch-table-readiness.test.mjs` |
| Diff size | +15 / −11 lines |

**Agent action:** PR remains **open** — **no merge**, **no push**, **no deploy**.

### A.2 Expected merge result (owner)

| Item | Expected after squash/merge to `main` |
|------|--------------------------------------|
| Tip commit on `main` | **`0a4df8b`** (or equivalent merge commit containing same diff) |
| Parent on `main` today | **`b1fcb0628a73e5694a09c937a4a2fa15f7992db2`** (`b1fcb06`) |
| Behavior change | `probeLaunchTable` uses `.select("id").limit(1)` instead of `select("id", { head: true, count: "exact" })` so missing tables return **PGRST205** and launch fails closed |

**Code delta (summary):**

- `lib/launch-table-readiness.ts` — non-HEAD row probe for each launch table.
- `lib/launch-table-readiness.test.mjs` — mocks updated to `select().limit()` chain.

**Out of scope for PR #25:** `platform_errors` DDL, video migration, billing, bucket flags.

### A.3 Preview vs Production (do not conflate)

| Deployment (GitHub `deployments` API) | SHA | Environment | Usable as Production proof? |
|--------------------------------------|-----|-------------|----------------------------|
| Production – music-data-base | **`b1fcb06`** | Production | **Yes** (current live) |
| Preview – music-data-base* | **`0a4df8b`** | Preview | **No** — uses **staging** Supabase per [10F](./phase-10f-production-video-storage-readiness-preflight.md) §2 |

### A.4 Owner merge checklist — PR #25

- [ ] Review PR diff: only `lib/launch-table-readiness.ts` + test file.  
- [ ] Confirm CI green on PR (if required by owner policy).  
- [ ] Merge PR #25 to `main` (owner action in GitHub).  
- [ ] Wait for Vercel **Production** deployment **Ready** (not Preview-only).  
- [ ] Run **Part A.5** verification below on **Production URL only**.  
- [ ] Do **not** treat Preview launch JSON or staging SQL as acceptance.

### A.5 Post-merge Production verification script (owner — after merge)

Run only when Vercel Production deployment reports a new SHA (expect **`0a4df8b`** or merge commit containing that diff).

**1) Deployment SHA**

```bash
gh api repos/zudon1226/music-data-base-/deployments \
  --jq '.[] | select(.environment | test("Production")) | {sha: .sha[0:7], created_at, environment} | select(.environment != null)' | head -1
```

**Expected:** `sha` starts with **`0a4df8b`** (or documents merge commit SHA with same file content).

**2) Production identity (HTTP)**

```bash
curl -sS https://www.digitalmusicdatabase.com/api/launch/supabase-server-identity
```

**Expected:** `"serverProjectRef":"aehuszoadgqtbkxsliyy"`, `"deploymentTier":"production"`.

**3) SQL — `platform_errors` (read-only)**

```bash
npx supabase db query --remote=aehuszoadgqtbkxsliyy --read-only \
  "select to_regclass('public.platform_errors') is not null as platform_errors_table;"
```

**Expected:** **`platform_errors_table": false`** (unchanged by app deploy).

**4) Launch status (HTTP)**

```bash
curl -sS https://www.digitalmusicdatabase.com/api/launch/status | \
  node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{const j=JSON.parse(d);const pe=j.tables?.find(t=>t.name==='platform_errors');console.log('overall ok:',j.ok);console.log('platform_errors:',pe);});"
```

**Expected after `0a4df8b` on Production:**

| Field | Expected |
|-------|----------|
| `platform_errors.ok` | **`false`** |
| `platform_errors.message` | Contains **missing table / PGRST205 / schema cache** (wording may vary) |
| Overall `ok` | **`false`** (required table failing) |

**5) If step 4 still shows `platform_errors` Ready while SQL is false — FAIL** — escalate; do not proceed to migration sign-off on launch alone.

### A.6 Production baseline **before** PR merge (evidence 2026-12-16)

Captured so post-merge delta is unambiguous. **This is current Production — not post-merge.**

| Check | Result | Classification |
|-------|--------|----------------|
| GitHub Production deployment SHA | **`b1fcb06`** | Confirmed |
| `serverProjectRef` | **`aehuszoadgqtbkxsliyy`** | **PASS** |
| SQL `platform_errors` | **absent** (`to_regclass` **false**) | **PASS** (catalog fact) |
| `/api/launch/status` `platform_errors` | **`ok: true`, `message: "Ready"`** | **FAIL** (false positive @ `b1fcb06`) |
| Overall launch `ok` | **`true`** | **FAIL** (should fail closed after PR) |
| `checkedAt` (sample) | `2026-12-16T14:34:23.365Z` | — |

**10E-C acceptance @ baseline:** **FAIL / BLOCKED** until PR #25 merges and A.5 passes.

---

## Part B — Migration `202612141200` execution readiness

### B.1 10G plan re-read

Full DDL inventory, preflight, post-verify, rollback, and apply options remain authoritative in [phase-10g-production-video-security-migration-execution-plan.md](./phase-10g-production-video-security-migration-execution-plan.md). Phase 10H **refreshes** Production evidence and consolidates owner checklists only.

### B.2 Catalog drift check vs 10G (2026-12-16)

Read-only re-probe on **`aehuszoadgqtbkxsliyy`** immediately before this document:

| Signal | 10G baseline | 10H re-check | Drift |
|--------|--------------|--------------|-------|
| Embedded preflight booleans (videos table, storage.objects, moderation_state, admin fns, SELECT baseline) | all **true** | all **true** | **None** |
| `migration_202612141200` history | **false** | **false** | **None** |
| `platform_errors` table | **false** | **false** | **None** |
| `public.videos` row count | **0** | **0** | **None** |
| `videos` / `songs` bucket `public` | **true** / **true** | **true** / **true** | **None** |
| `public_catalog_read` on `videos` | **Present** | **Present** | **None** |
| `videos_bucket_select_guard` | **Absent** | **Absent** | **None** |

**Conclusion:** Production catalog has **not materially changed** since 10G preparation. Migration remains **CONDITIONALLY SAFE** on preflight evidence ([10G](./phase-10g-production-video-security-migration-execution-plan.md) executive verdict).

### B.3 `pg_policies` backup (Production — store securely offline)

**Do not commit full policy dumps to git if they contain environment-specific nuances.** Owner should run the query below **immediately before apply** and save JSON/SQL to private storage. Values below are a **10H read-only snapshot** for rollback template alignment.

**Backup query (run before DDL):**

```sql
select schemaname, tablename, policyname, permissive, roles::text, cmd, qual::text, with_check::text
from pg_policies
where (schemaname = 'public' and tablename = 'videos')
   or (schemaname = 'storage' and tablename = 'objects'
       and policyname in (
         'app_public_bucket_read_v2',
         'app_bucket_select_boundary_v2'
       ))
order by schemaname, tablename, policyname;
```

**Snapshot — policies replaced by `202612141200` (rollback-critical):**

| schemaname | tablename | policyname | permissive | roles | cmd | qual (summary) |
|------------|-----------|------------|------------|-------|-----|----------------|
| public | videos | `public_catalog_read` | PERMISSIVE | anon, authenticated | SELECT | **`true`** |
| storage | objects | `app_public_bucket_read_v2` | PERMISSIVE | anon, authenticated | SELECT | `bucket_id` ∈ **songs, videos**, covers, albums, producer-beats, ringtone-previews |
| storage | objects | `app_bucket_select_boundary_v2` | RESTRICTIVE | anon, authenticated | SELECT | Pre-migration boundary; **videos** in anon-whitelisted array branch (full text in owner export) |

**Snapshot — policies on `public.videos` unchanged by migration (retain in backup for incident context):**

| policyname | cmd | qual / with_check (summary) |
|------------|-----|-----------------------------|
| `owners_delete` | DELETE | `user_id = auth.uid()` |
| `owners_insert` | INSERT | with_check: owner + `can_upload_video_content` |
| `owners_update` | UPDATE | owner match |
| `platform_admin_full_access` | ALL | `is_platform_admin()` |

### B.4 Rollback template cross-check ([10G](./phase-10g-production-video-security-migration-execution-plan.md) §7.2)

| Rollback step in 10G | 10H backup alignment |
|----------------------|----------------------|
| Drop `videos_anon_read_clear_catalog`, `videos_authenticated_read_catalog_and_own` | N/A pre-apply — created only after migration |
| Drop new storage policies | N/A pre-apply |
| Recreate `public_catalog_read` with saved `qual` | **Ready** — snapshot qual = **`true`** |
| Recreate `app_public_bucket_read_v2` | **Ready** — snapshot includes **`videos`** in array |
| Recreate `app_bucket_select_boundary_v2` | **Ready** — owner must use **full** `qual` from export (lengthy; not abbreviated in audit) |

Rollback **weakens** security — emergency availability only.

### B.5 Apply commands and expected outcomes (document only — not executed)

**Recommended path:** [10G](./phase-10g-production-video-security-migration-execution-plan.md) **Option A** — single-file SQL editor paste.

```text
File: supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql
Project: aehuszoadgqtbkxsliyy (Production only)
```

| Step | Expected outcome |
|------|------------------|
| Run entire file in one transaction | Success; no `preflight abort` exception |
| On missing prerequisite | Exception; **full ROLLBACK**; policies unchanged |
| On success | `COMMIT`; `public_catalog_read` **gone**; four new/replaced storage policy names present |

**Not recommended without tail audit:** `npx supabase db push` ([10B](./phase-10b-deep-database-parity.md) — migration tail **DIFFERENT**).

### B.6 Post-verification (read-only after authorized apply)

From [10G](./phase-10g-production-video-security-migration-execution-plan.md) §6:

```sql
-- No public_catalog_read; new video SELECT policy names present
select policyname, cmd from pg_policies
where schemaname = 'public' and tablename = 'videos' order by policyname;

-- Four storage policies; app_public must not mention videos
select policyname, qual::text like '%videos%' as mentions_videos
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
  and policyname in ('videos_bucket_select_guard','app_authenticated_videos_bucket_read_v2',
    'app_public_bucket_read_v2','app_bucket_select_boundary_v2');
```

**Application smoke (no signed URLs in logs):** random `POST /api/videos/{uuid}/playback` → **404**; identity endpoint still **`aehuszoadgqtbkxsliyy`**.

### B.7 Recovery steps (summary)

1. Playback regression → policy restore from §B.3 export (10G §7.2 template).  
2. Partial failure → unlikely inside single transaction; if manual edits occurred, restore from export.  
3. Re-run 10G §5 preflight to confirm baseline or post-apply state.

### B.8 Final owner execution checklist — migration

**Prerequisites**

- [ ] Part A.5 **PASS** after PR #25 (launch fail-closed for missing `platform_errors`) — **recommended order**, not a migration preflight dependency.  
- [ ] Written authorization for Production policy DDL on **`aehuszoadgqtbkxsliyy`**.  
- [ ] Operator available for 30–60 minutes monitoring.

**Immediately before apply**

- [ ] Re-run 10G §5 preflight SQL — all booleans **true**; `video_rows` noted.  
- [ ] Run §B.3 backup query; save offline copy.  
- [ ] Confirm no other operator applying DB changes.

**Apply**

- [ ] Paste `202612141200_video_catalog_rls_and_storage_guard.sql` in Production SQL editor **once**.  
- [ ] Confirm success message / no exception.

**Immediately after apply**

- [ ] §B.6 SQL policy checks.  
- [ ] Launch status + identity HTTP (launch may still fail on `platform_errors` — expected).  
- [ ] Optional: owner browser playback smoke when a **clear** catalog video exists (**NOT_VERIFIED** today — **0** video rows).

**Do not**

- [ ] Toggle bucket `public` flags in same window (Part C — separate authorization).  
- [ ] Edit `schema_migrations` history manually without ops plan.

---

## Part C — Separate workstream: private `songs` and `videos` buckets

**Scope:** Planning only. **No** `UPDATE storage.buckets` in Phase 10H.

### C.1 Current Production vs app intent

| Bucket | Production `public` | Staging `public` | App expectation |
|--------|---------------------|------------------|-----------------|
| `videos` | **true** | **false** | `lib/video-private-bucket-policy.ts` — Production ref in `PRIVATE_VIDEOS_BUCKET_PROJECT_REFS`; signed playback via `POST /api/videos/[id]/playback` |
| `songs` | **true** | **false** | Widespread `buildSongPublicUrl` / persisted `audio_url` public URLs; `/api/audio` **falls back** to `fetchPublicSongBlob` after service-role `download` fails |

Migration **`202612141200`** tightens **RLS** but **does not** set buckets private. Bucket privacy is a **second** authorized change.

### C.2 Application paths depending on **public** Storage URLs

| Area | Path / symbol | Dependency |
|------|---------------|--------------|
| Song upload | `app/api/upload-audio/route.ts` | `getPublicUrl` / `buildSongPublicUrl`; persists `audio_url` |
| Song upload (UI) | `app/page.tsx` | `buildSongPublicUrl` after `songs` upload |
| Song playback helper | `lib/song-storage-path.ts` | `buildSongPublicUrl`, `SONGS_PUBLIC_PATH_MARKER` |
| Song queue / player | `lib/desktop-media-queue.ts` | `publicUrlFromStoragePath` fallback; `/api/audio?...` when song id present |
| Song stream API | `app/api/audio/route.ts` | `fetchPublicSongBlob` — **`/storage/v1/object/public/songs/`** fallback |
| Video upload | `app/api/video-upload/route.ts`, `app/api/upload-video/route.ts` | Public URL probe when `!isPrivateVideosBucketPlaybackRequired()`; Production ref **requires private mode** — empty `video_url`, signed playback |
| Video UI (legacy) | `app/page.tsx` | `getPublicUrl` on `videos` when synthesis allowed |
| Video repair | `app/api/videos/repair-urls/route.ts` | Probes **`/object/public/videos/`** (skips when private mode) |
| Admin cleanup | `app/api/platform/storage-cleanup/route.ts` | Detects `/object/public/{bucket}/` in stored URLs |
| Canonical URL hygiene | `lib/canonical-video.ts` | References public markers for songs/videos |
| Runtime URL tests | `lib/supabase-runtime-public-urls.test.mjs` | Production host on built public URLs |

### C.3 Proposed bucket-privacy execution phases (owner authorization each)

| Phase | Action | Risk |
|-------|--------|------|
| **C3.1** | Apply **`202612141200`** first (RLS/storage policies) | Policy-only — [10G](./phase-10g-production-video-security-migration-execution-plan.md) |
| **C3.2** | Set **`videos.public = false`** on Production | Low for app if signed playback + empty `video_url` already live; verify `createSignedUrl` path |
| **C3.3** | Set **`songs.public = false`** on Production | **Higher** — many rows may store public `audio_url`; `/api/audio` must succeed via **service-role `download` only** |
| **C3.4** | Optional URL hygiene | Backfill or tolerate legacy `audio_url` / `video_url` public links in DB |

### C.4 Required compatibility tests (run against **Production** only when authorized — not in 10H)

| Bucket | Test type | Script / route |
|--------|-----------|----------------|
| Videos | Unit | `lib/video-private-bucket-policy.test.mjs`, `lib/video-playback-access.test.mjs` |
| Videos | HTTP signed playback | Pattern from `scripts/verify-staging-video-playback-http.mjs` — **adapt ref to Production** with owner IDs only |
| Videos | Storage RLS | Pattern from `scripts/verify-staging-video-rls-storage.mjs` |
| Videos | Bundle gate | `scripts/verify-staging-video-storage-security-gate.mjs` (staging-oriented — requires Production env fork) |
| Videos | Upload | `scripts/verify-video-upload-compatibility.mjs` |
| Songs | API stream | `GET /api/audio?path=…&songId=…` for entitled clear-catalog song — **no public URL** |
| Songs | Upload | Owner upload via `upload-audio` / UI — confirm row playable without public object URL |
| Songs | Player | Desktop + mobile play via `/api/audio` same-origin |
| Both | Anon direct object | Anonymous HTTP to `/storage/v1/object/public/{bucket}/…` → **deny** after private + RLS |
| Both | CDN cache | Pattern from `scripts/verify-staging-storage-cdn-cache-probe.mjs` if CDN fronting Storage |

**Service-role:** `download`, `createSignedUrl`, admin `storage-cleanup` must remain functional with private buckets.

### C.5 Owner decisions — bucket workstream

1. **Order:** policies (`202612141200`) **before** or **with** bucket flags? **Recommended:** policies first, then `videos` private, then `songs` private after audio fallback verified.  
2. **Songs strategy:** Rely on `/api/audio` + service role only vs introduce signed song URLs (product/engineering — **not** mandated in 10H).  
3. **Legacy URLs:** Repair job vs gradual natural turnover for stored public URLs in `songs.audio_url` / `videos.video_url`.  
4. **HTTP acceptance:** Owner-run deny probes on real object paths (paths **not** recorded in audit).

---

## What is ready vs blocked

### Ready

| Item | Location |
|------|----------|
| PR #25 merge checklist | §A.4 |
| Post-merge Production verification steps | §A.5 |
| Migration preflight / post-verify / rollback | [10G](./phase-10g-production-video-security-migration-execution-plan.md) + §B |
| Policy backup snapshot + rollback cross-check | §B.3–B.4 |
| Final migration execution checklist | §B.8 |
| Bucket privacy workstream plan | §C |

### Blocked

| Item | Owner action required |
|------|------------------------|
| Launch false positive on Production | Merge **PR #25**; verify §A.5 |
| Migration apply | Explicit Production DDL authorization + §B.8 |
| Full video/storage parity with staging | Bucket privacy §C + HTTP probes |
| `platform_errors` table / launch green | Separate DDL or launch-list decision ([10C](./phase-10c-production-database-remediation-plan.md) §B) |
| Google Play ship | Explicitly **on hold** |

### Owner decisions required (ordered recommendation)

1. **Merge PR #25** and confirm Production deploy + §A.5 (**launch fail-closed**).  
2. **Authorize** `202612141200` apply with §B.3 backup and §B.8 checklist.  
3. **Authorize** bucket privacy phases §C3.2–C3.4 when ready (separate from migration).  
4. **`platform_errors`:** create table on Production **or** remove from required launch tables (product ops).  
5. **Google Play:** remain on hold until Production security + launch integrity signed off.

---

## Safety attestation

Read-only Production SQL and HTTP; GitHub PR inspection; no DDL/DML, migration execution, bucket or policy changes, merge, push, or deploy. No credentials or signed URLs in this document. Unrelated WIP preserved.

---

## Related

- [phase-10g-production-video-security-migration-execution-plan.md](./phase-10g-production-video-security-migration-execution-plan.md)  
- [phase-10f-production-video-storage-readiness-preflight.md](./phase-10f-production-video-storage-readiness-preflight.md)  
- [phase-10e-c-launch-probe-correction.md](./phase-10e-c-launch-probe-correction.md)  
- [public-beta-readiness-master-audit.md](./public-beta-readiness-master-audit.md)  
- [staging-production-parity-audit.md](./staging-production-parity-audit.md)