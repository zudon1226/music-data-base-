# Phase 10Q — Production songs/videos bucket privacy final preflight

**Prepared (UTC):** 2026-12-16T18:15:00Z  
**Production Supabase:** `aehuszoadgqtbkxsliyy`  
**Continues:** [phase-10h-production-execution-readiness.md](./phase-10h-production-execution-readiness.md) §C, [phase-10p-production-video-policy-migration-result.md](./phase-10p-production-video-policy-migration-result.md)  
**Staging reference:** `jzlegcbotqfzevtczwhx` (read-only parity context only)

**Method:** Production read-only HTTP + SQL; static repository trace; **no** DDL/DML, bucket/policy changes, deploy, env edits, test data, or Git write operations.

**Legend:** **PASS** | **FAIL** | **READY** | **NOT_VERIFIED** | **BLOCKED**

**Android / Google Play:** **on hold**.

---

## Final verdict: **READY FOR OWNER AUTHORIZATION** (bucket flags only) with **documented code risks**

Phase **10P** satisfied the prerequisite (**`202612141200`** policy bundle on Production). The app @ **`32c1a6e`** already enables **signed video playback** for the Production project ref. **`videos.public = false`** is **lower risk** if owner runs the post-flag verification matrix. **`songs.public = false`** is **higher risk** until song URL persistence and `/api/audio` fallbacks are tightened (remediation below recommended **before** or **in the same release** as the songs flag).

**Stop before execution:** This document ends at the execution plan. Bucket `UPDATE` requires explicit owner authorization per step.

---

## 1. Production state (read-only, 2026-12-16T18:15Z)

### 1.1 Identity and deploy

| Check | Result | Verdict |
|-------|--------|---------|
| `GET /api/launch/supabase-server-identity` | `serverProjectRef`: **`aehuszoadgqtbkxsliyy`**, `deploymentTier`: **production** | **PASS** |
| Launch tables | **`ok: true`**, **60 / 60** Ready | **PASS** |
| Vercel Production deploy (GitHub) | **`32c1a6ea34ad80754d411454f86e30e5748933af`** (`32c1a6e`) @ 2026-12-16T14:53:07Z | **PASS** (unchanged since 10P) |

### 1.2 Storage buckets (must remain `public: true` through Phase 10Q)

| Bucket | `storage.buckets.public` | Verdict |
|--------|--------------------------|---------|
| `videos` | **`true`** | **PASS** (unchanged; 10Q read-only) |
| `songs` | **`true`** | **PASS** (unchanged; 10Q read-only) |

### 1.3 Phase 10P video policies (still present)

**`public.videos`**

| policyname | Present |
|------------|---------|
| `public_catalog_read` | **No** |
| `videos_anon_read_clear_catalog` | **Yes** (`moderation_state = 'clear'`) |
| `videos_authenticated_read_catalog_and_own` | **Yes** (clear OR owner OR `is_platform_admin()`) |
| `owners_*`, `platform_admin_full_access` | **Yes** (unchanged set) |

**`storage.objects` (video bundle)**

| policyname | Notes |
|------------|--------|
| `videos_bucket_select_guard` | RESTRICTIVE — present |
| `app_authenticated_videos_bucket_read_v2` | present |
| `app_public_bucket_read_v2` | **`videos` excluded**; **`songs` included** |
| `app_bucket_select_boundary_v2` | rewritten — present |

**`app_public_bucket_read_v2.qual`:**  
`bucket_id = ANY (ARRAY['songs','covers','albums','producer-beats','ringtone-previews'])`

### 1.4 Helper functions

| Function | Present |
|----------|---------|
| `public.is_platform_admin` | **Yes** |
| `storage_policy_is_platform_admin()` | **Yes** |

### 1.5 Migration history (inspect only — **not** modified)

| Metric | Production |
|--------|------------|
| `schema_migrations` row count | **14** (legacy tail naming) |
| `202612141200` row | **`false`** (DDL applied via `db query -f` in 10P — [expected](./phase-10p-production-video-policy-migration-result.md)) |
| Sample tail versions (like `202612%`) | **`20261210022218`** present |

**Operational note:** Bucket privacy does **not** require a new migration file; it is `UPDATE storage.buckets SET public = false WHERE id IN ('videos','songs')` (owner SQL/dashboard), separate from `schema_migrations` repair.

---

## 2. Application dependency trace

### 2.1 Summary: what breaks when `public` becomes `false`?

| Surface | `videos` private | `songs` private |
|---------|------------------|-----------------|
| Anonymous **`/storage/v1/object/public/{bucket}/…`** HTTP | **Denied** (bucket gate + RLS) | **Denied** |
| Catalog **metadata** (`public.videos` / `public.songs` SELECT) | **Unchanged** — clearance RLS (10P) | **Unchanged** — existing song read policies |
| **Service-role** `storage.download` / `createSignedUrl` | **Should work** if object path valid | **Should work** if object path valid |
| Client using **persisted** `audio_url` / `video_url` **public** URLs | **Broken** unless signed/API path | **Broken** unless `/api/audio` or download route |
| **`getPublicUrl`** / **`buildSongPublicUrl`** / **`buildVideoPublicStorageUrl`** | URLs **invalid** for anonymous fetch | URLs **invalid** for anonymous fetch |

### 2.2 Songs — paths and break risk

| ID | File / symbol | Behavior today | Breaks if `songs` private? | Severity |
|----|---------------|----------------|----------------------------|----------|
| S1 | `lib/song-storage-path.ts` — `buildSongPublicUrl` | Builds `/object/public/songs/…` | Persisted URLs + any direct client fetch | **High** |
| S2 | `app/api/upload-audio/route.ts` — `getPublicSongUrl` | `getPublicUrl` + `buildSongPublicUrl`; stores **`audio_url`** | DB rows keep dead public URLs | **Medium** (playback may still work via path) |
| S3 | `app/page.tsx` — upload save | `buildSongPublicUrl(savedStoragePath)` for `audio_url` | Same as S2 | **Medium** |
| S4 | `app/page.tsx` — `getAudioPlaybackUrl` | Prefers **`/api/audio?path=&songId=`** when `storage_path` resolvable | **Low** for main player | **PASS** path |
| S5 | `app/page.tsx` — `getAudioPlaybackUrl` fallback | Uses raw **`song.audio`** HTTP URL if no path | **Fails** when URL was public Storage | **High** for legacy rows |
| S6 | `app/api/audio/route.ts` — `resolveAudioDownload` | Service **`download`** then **`fetchPublicSongBlob`** | Public fallback **fails** (expected); rely on download | **Low** if download always succeeds |
| S7 | `lib/desktop-media-queue.ts` — `resolveSongPlayableUrl` | With `songId` → `/api/audio?…`; **without** `songId` → `publicUrlFromStoragePath` | Queue/edge cases without id → **broken** | **Medium** |
| S8 | `app/api/songs/[id]/download/route.ts` | Service `download` stream; no signed redirect | **Should work** | **Low** |
| S9 | Producer beats / marketplace rows | `audio_url` from uploads | Direct URL play **broken** | **Medium** |
| S10 | `lib/ringtone-jobs.ts` | Reads source from **`songs`** bucket via service client | Processing **should work** (service role) | **Low** |
| S11 | `lib/canonical-video.ts` — `isAudioOnlyUrl` | Detects public **songs** URLs in video fields | Hygiene only | **Low** |
| S12 | `app/api/platform/storage-cleanup/route.ts` | Parses `/object/public/songs/` in stored URLs | Admin tooling | **Low** |

**No** `PRIVATE_SONGS_BUCKET_*` module exists (unlike videos).

### 2.3 Videos — paths and break risk

| ID | File / symbol | Behavior today | Breaks if `videos` private? | Severity |
|----|---------------|----------------|----------------------------|----------|
| V1 | `lib/video-private-bucket-policy.ts` | Production ref ∈ **`PRIVATE_VIDEOS_BUCKET_PROJECT_REFS`** | App already **expects** private behavior | **PASS** (intent) |
| V2 | `lib/video-signed-playback-client.ts` + `app/page.tsx` | `POST /api/videos/{id}/playback` → **`signedUrl`** | Primary catalog playback | **Low** |
| V3 | `app/api/videos/[id]/playback/route.ts` | Service `createSignedUrl` after RLS-aligned access check | **Should work** | **Low** |
| V4 | `lib/canonical-video.ts` — `resolveVideoPlaybackUrl` | With private mode: may return **`legacyPublicVideoUrl`** from DB | Legacy rows still point at **public** URLs → **404** unless client refreshes signed URL | **Medium** |
| V5 | `lib/desktop-media-queue.ts` — `resolveVideoPlayableUrl` | Fallback `publicUrlFromStoragePath` for videos | **Broken** when synthesis disabled | **Medium** (signed client path preferred) |
| V6 | `app/api/video-upload/route.ts` | Empty `video_url` when private; verify tolerates no public HEAD | **PASS** | **Low** |
| V7 | `app/api/videos/repair-urls/route.ts` | Skips public repair when private mode | **PASS** | **Low** |
| V8 | `app/api/videos/[id]/download/route.ts` | Service `download` attachment | **Should work** | **Low** |
| V9 | `app/api/videos/route.ts` | May still **synthesize** public URL strings in API responses | UI that skips signed client → **broken** | **Medium** |
| V10 | `app/page.tsx` (legacy) | `getPublicUrl` when synthesis allowed | Disabled for Production ref in policy | **Low** |

### 2.4 Shared / admin

| Area | Files | Bucket privacy impact |
|------|-------|------------------------|
| Storage cleanup | `app/api/platform/storage-cleanup/route.ts` | Uses service role; **OK** |
| Producer admin delete | `app/api/producers/route.ts` | `storage.remove` on **songs** | **OK** (service role) |
| Ringtone delivery | `app/api/ringtones/download/[ticket]/route.ts` | **`ringtone-downloads`** bucket | **Independent** of songs/videos **public** flags |
| Podcast playback | `app/api/podcasts/playback/route.ts` | Other buckets + signed URLs | **Independent** |

---

## 3. Remediation proposals (smallest safe changes — **not** applied in 10Q)

Goal: **Public catalog metadata** unchanged; **media bytes** only via authorized server paths (service download, signed URL, or same-origin `/api/audio`).

### 3.1 Songs (recommended before `songs.public = false`)

| Priority | Change | File | Proposal |
|----------|--------|------|----------|
| **P0** | Remove public HTTP fallback after private flag | `app/api/audio/route.ts` | Delete or gate `fetchPublicSongBlob` behind `songs` bucket still public (env or `readConfiguredSupabaseProjectRef` + explicit **private songs** list). On failure, return **404/500** without leaking public URL. |
| **P0** | Never emit public URL without `songId` in queue | `lib/desktop-media-queue.ts` | In `resolveSongPlayableUrl`, always prefer `/api/audio?…&songId=` when `id` present; when only path known, use `/api/audio?path=` (guard already applies) — **never** `publicUrlFromStoragePath` for **songs** on Production. |
| **P1** | Stop persisting permanent public `audio_url` | `app/api/upload-audio/route.ts`, `app/page.tsx` | Store **empty** `audio_url` or same-origin relative marker; keep **`storage_path`** canonical (mirror `persistedVideoUrlForPrivateBucket` pattern — new `lib/song-private-bucket-policy.ts` optional thin module). |
| **P1** | Client playback fallback | `app/page.tsx` `getAudioPlaybackUrl` | Remove or narrow fallback to raw `song.audio` when URL matches `SONGS_PUBLIC_PATH_MARKER` and bucket private. |
| **P2** | Producer beats | beat upload paths | Same persistence rule as songs. |
| **P2** | Tests | new `lib/audio-playback-private-bucket.test.mjs` | Assert `/api/audio` does not call public fetch when private; assert `getAudioPlaybackUrl` never returns `/object/public/songs/`. |
| **P2** | Extend | `lib/supabase-runtime-public-urls.test.mjs` | Today asserts Production queue URL **is** public host — update when private songs policy lands. |

### 3.2 Videos (recommended before or with `videos.public = false`)

| Priority | Change | File | Proposal |
|----------|--------|------|----------|
| **P1** | Disable legacy public URL as durable playback | `lib/canonical-video.ts` | When `isPrivateVideosBucketPlaybackRequired()`, do **not** return `legacyPublicVideoUrl` from `considerDirect` — return `missing_playable_url` so client **must** call signed playback. |
| **P1** | Queue resolver | `lib/desktop-media-queue.ts` | Omit `publicUrlFromStoragePath` fallback for **videos** when private mode. |
| **P2** | API list hygiene | `app/api/videos/route.ts` | Omit synthesized public URLs in JSON; expose `storage_path` only. |
| **P2** | Tests | `lib/video-private-bucket-policy.test.mjs`, `scripts/verify-video-playback-regression.mjs` | Already cover Production ref; extend for **no** public URL in canonical resolver when private. |

### 3.3 URL / authorization model (target state)

| Media | Catalog visibility | Byte delivery |
|-------|-------------------|---------------|
| **Songs** | `public.songs` RLS (clear catalog + owner) | **`GET /api/audio`** (session + moderation guard + service `download`) or **`POST /api/songs/{id}/download`** |
| **Videos** | `public.videos` RLS (10P) | **`POST /api/videos/{id}/playback`** → short-lived **`createSignedUrl`**; download via **`POST /api/videos/{id}/download`** |
| **Ringtones** | Marketplace rows | Ticket routes → **`ringtone-downloads`** service download (unchanged) |

**No** anonymous permanent `/object/public/songs|videos/…` links in product flows after remediation.

---

## 4. Production acceptance matrix (prepare only — do not run mutating tests in 10Q)

Run on **https://www.digitalmusicdatabase.com** only after authorized bucket change. Use owner-known **clear** catalog IDs; **do not** record object paths or signed URLs in audit logs.

| ID | Actor | Case | Expected after private bucket |
|----|-------|------|-------------------------------|
| B1 | anon | HTTP `GET /storage/v1/object/public/videos/…` (known path) | **403/404** |
| B2 | anon | HTTP `GET /storage/v1/object/public/songs/…` | **403/404** |
| B3 | anon | PostgREST `videos` SELECT | **Clear rows only** (metadata) |
| B4 | anon | PostgREST `songs` SELECT clear catalog | **Metadata visible** (policy unchanged) |
| B5 | anon | `POST /api/videos/{clearId}/playback` clear video | **200** + `signedUrl` (when row exists) |
| B6 | anon | `POST /api/videos/{pendingId}/playback` | **404** |
| B7 | auth non-owner | `POST /api/videos/{foreignPending}/playback` | **404** |
| B8 | owner | Video upload + play | **Success** via signed URL |
| B9 | anon / listener | `GET /api/audio?songId=&path=` clear song | **200** audio stream |
| B10 | anon | `GET /api/audio` pending / held song | **404** |
| B11 | premium listener | `POST /api/songs/{id}/download` | **200** attachment |
| B12 | signed URL | Wait past TTL / replay | **Refresh** via new `POST …/playback` |
| B13 | owner | `POST /api/videos/repair-urls` | Skips public repair (private mode) |
| B14 | entitled user | Ringtone ticket `GET /api/ringtones/download/{ticket}` | **200** (independent buckets) |
| B15 | — | Launch `GET /api/launch/status` | **60/60** |
| B16 | — | Identity endpoint | **`aehuszoadgqtbkxsliyy`** |

**Scripts to adapt (local/owner env with Production **read-only** HTTP where possible):**

- `npm run verify:media-download` (static)
- `node lib/video-private-bucket-policy.test.mjs`
- `node scripts/verify-video-playback-regression.mjs`
- Patterns from `scripts/verify-staging-video-playback-http.mjs`, `verify-staging-video-rls-storage.mjs`, `verify-staging-storage-cdn-cache-probe.mjs` — **fork ref to Production**, no staging writes

**Gap:** Production **0** video rows ([10P](./phase-10p-production-video-policy-migration-result.md)) — video playback rows **NOT_VERIFIED** until owner publishes a clear catalog video.

---

## 5. Execution plan (safest order — **not executed** in 10Q)

```mermaid
flowchart TD
  A[10P policies applied] --> B{Optional code remediation}
  B --> C[Deploy app to Production SHA]
  C --> D[Owner: videos.public = false]
  D --> E[Post-verify video matrix B1,B5-B8,B12-B13,B15-B16]
  E --> F{Pass?}
  F -->|No| R[Rollback: videos.public = true]
  F -->|Yes| G[Owner: songs.public = false]
  G --> H[Post-verify audio matrix B2,B9-B11,B14-B16]
  H --> I{Pass?}
  I -->|No| S[Rollback: songs.public = true]
  I -->|Yes| J[Optional CDN/cache deny probes]
```

### Step detail

| Step | Action | Owner auth | Rollback |
|------|--------|------------|----------|
| **0** | Confirm **10P** policies + launch **60/60** | — | — |
| **1** | Merge/deploy song + video remediation (§3) if desired | GitHub / Vercel | Redeploy prior SHA |
| **2** | Capture **pre** bucket row: `select id, public from storage.buckets where id in ('videos','songs')` | Read-only | — |
| **3** | `UPDATE storage.buckets SET public = false WHERE id = 'videos'` | **Required** | `public = true` |
| **4** | Video verification matrix | — | — |
| **5** | `UPDATE storage.buckets SET public = false WHERE id = 'songs'` | **Required** | `public = true` |
| **6** | Audio + download + ringtone matrix | — | — |
| **7** | Document results (future **10R** execution doc) | — | — |

**Do not** in the same window: migration history repair, unrelated DDL, env changes, or Google Play release.

**Recommended SQL (owner — not run in 10Q):**

```sql
-- After backup + authorization only
update storage.buckets set public = false where id = 'videos';
-- verify, then:
update storage.buckets set public = false where id = 'songs';
```

---

## 6. Remaining risks (exact)

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Legacy **`audio_url`** / **`video_url`** public URLs in DB | **High** | Playback/download fails for those rows until re-upload or repair | §3 persistence + owner smoke on representative songs |
| `/api/audio` **public fetch** masks service `download` failures today | **Medium** | Silent breakage when bucket private | Remove fallback (§3.1 P0) |
| **0** Production videos | **Certain** | Video matrix **NOT_VERIFIED** | Owner test clip before Android ship |
| **`desktop-media-queue`** public fallbacks | **Medium** | Secondary surfaces break | §3.1 P0 / §3.2 P1 |
| CDN cache of former public objects | **Unknown** | Anon may read cached bytes briefly | `verify-staging-storage-cdn-cache-probe` pattern on Production |
| Bucket flip without deploy | **Low** for video / **Med** for songs | App partially ready @ `32c1a6e` | Deploy remediation before **songs** flip |
| `schema_migrations` drift | **Low** for bucket ops | Ops confusion only | Optional repair **separate** from bucket work |

---

## 7. Owner authorization required

1. **Authorize** optional **code remediation** (§3) + Production **deploy** (if not relying solely on `32c1a6e` behavior).  
2. **Authorize** `videos.public = false` on **`aehuszoadgqtbkxsliyy`** with §4 video checks.  
3. **Authorize** `songs.public = false` only after **B9–B11** strategy accepted (service `/api/audio` + downloads).  
4. **Explicit rollback** authority (`public = true`) if matrix fails.  
5. **Google Play:** remain **on hold**.

---

## Safety attestation

Read-only Production probes and static analysis only. No bucket flags changed. No migrations applied. No commits required for this preflight document.