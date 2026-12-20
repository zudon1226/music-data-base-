# Phase 10S.10 — Production video private-bucket acceptance preparation

**Production ref:** `aehuszoadgqtbkxsliyy`  
**Production URL:** https://www.digitalmusicdatabase.com  
**Deployed `main` SHA (reference):** `e541e7e` (local branch `fix/phase-10r-private-media-delivery` @ `0f788aa`; WIP preserved)  
**Prior evidence:** [10P](./phase-10p-production-video-policy-migration-result.md), [10S.9](./phase-10s9-cdn-cache-and-production-private-media-readiness.md), staging [10S.4](./phase-10s4-private-media-readiness-gaps.md) B1/B5  

**Executed:** 2026-12-17 · **Read-only** Production SQL/HTTP · **No** writes, bucket flip, migrations, fixtures, credentials, or deploy.

---

## 1. Production read-only inventory

### 1.1 Storage & policies

| Item | State |
|------|--------|
| `storage.buckets.videos.public` | **`true`** (unchanged) |
| `videos_bucket_select_guard` | **Present** |
| `app_authenticated_videos_bucket_read_v2` | **Present** |
| `app_public_bucket_read_v2` | **`videos` not** in bucket list (qual includes `songs`, `covers`, `albums`, `producer-beats`, `ringtone-previews` — per [10P](./phase-10p-production-video-policy-migration-result.md)) |

### 1.2 `public.videos` metadata (RLS)

| Policy | Roles | Effect |
|--------|-------|--------|
| `videos_anon_read_clear_catalog` | anon | SELECT where `moderation_state = 'clear'` |
| `videos_authenticated_read_catalog_and_own` | authenticated | clear **or** own row **or** platform admin |

### 1.3 Catalog (no paths / URLs logged)

| Metric | Count |
|--------|------:|
| **Total** `public.videos` rows | **0** |
| `moderation_state = 'clear'` with non-empty `storage_path` | **0** |

**B5 catalog fixture:** **None** on Production today — no existing row can exercise signed byte delivery on live data.

### 1.4 Deployed code (signed playback vs public fallback)

| Check | Evidence |
|-------|----------|
| Production server identity (HTTP) | `serverProjectRef=aehuszoadgqtbkxsliyy`, `mode=production` |
| Signed playback enabled on Production ref | `isProductionVideoSignedPlaybackServerEnabled()` / `isPrivateVideosBucketProjectRef` — **true** in repo @ deployed lineage ([`lib/video-playback-staging-server.ts`](../../lib/video-playback-staging-server.ts)) |
| Public URL synthesis | `maySynthesizePublicPlaybackUrlFromStoragePath()` → **false** on Production ref ([`lib/video-private-bucket-policy.test.mjs`](../../lib/video-private-bucket-policy.test.mjs)) |
| Playback API issues signed URL only | `POST /api/videos/{id}/playback` → `createSignedUrl` (no INSERT/UPDATE) ([`app/api/videos/[id]/playback/route.ts`](../../app/api/videos/[id]/playback/route.ts)) |
| Live denial (no catalog row) | `POST …/playback` body `{}`, id `00000000-0000-0000-0000-000000000001` → **404** `NOT_FOUND`, **no** `signedUrl` in JSON (redacted summary) |

**Gap:** While `videos.public = true`, **public** Storage URLs may still serve bytes for objects that exist; RLS guard applies to `/object/videos/…` without public bucket path. With **zero** rows, B1/B5 byte probes are **unproven** on Production.

---

## 2. B5 acceptance preparation ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md) B5, B6, B1)

### 2.1 Staging evidence (proxy for code path)

| Case | Staging result ([10S.4](./phase-10s4-private-media-readiness-gaps.md), [10S.9](./phase-10s9-cdn-cache-and-production-private-media-readiness.md)) |
|------|--------|
| B1 anon `/object/public/videos/…` | **400** (bucket private on staging) |
| B5 `POST /api/videos/{clearId}/playback` | **200** + signed HEAD **200** `video/mp4` (URL not logged) |
| B6 non-catalog id | **404** `NOT_FOUND` |
| Anon `/object/videos/…` | **Denied** at origin (cache-bust) |

### 2.2 Production requests & expected checks (when `clearId` exists)

**Host:** `https://www.digitalmusicdatabase.com`  
**Do not log** `storage_path`, `signedUrl`, or JWTs in audits.

| ID | Method | Request | Auth | Expected | Byte / content check |
|----|--------|---------|------|----------|----------------------|
| **B1a** | `HEAD` | `{SUPABASE}/storage/v1/object/public/videos/{path}` | anon apikey | **403/404** **after** `public=false`; **200** possible **before** flip while bucket public | No body retention |
| **B1b** | `GET` | `{SUPABASE}/storage/v1/object/videos/{path}?cacheBust={ts}` | anon | **400/404** (guard) | No audio/video bytes |
| **B5a** | `POST` | `/api/videos/{clearId}/playback` | none or anon | **200**, JSON `ok: true`, `code` absent | **Do not persist** `signedUrl` |
| **B5b** | `HEAD` | issued signed URL (in-memory only) | none | **200**, `content-type` starts with `video/` | Discard URL after check |
| **B5c** | `GET` | signed URL `Range: bytes=0-15` | none | **200/206** | Bytes 4–7 ASCII **`ftyp`** |
| **B6** | `POST` | `/api/videos/00000000-0000-0000-0000-000000000001/playback` | none | **404** `NOT_FOUND` | **Verified 10S.10** live |
| **B6b** | `POST` | `/api/videos/{pendingOrHoldId}/playback` | anon | **404** (moderation guard) | Requires hold row |

**Note:** `POST …/playback` is **read-only** with respect to DB/Storage objects: server reads `videos` row + `createSignedUrl` only.

### 2.3 Existing verifier coverage

| Tool | Covers |
|------|--------|
| [`scripts/verify-staging-video-playback-http.mjs`](../../scripts/verify-staging-video-playback-http.mjs) | Public HEAD fail + POST playback + signed HEAD/range **ftyp** (localhost staging env) |
| [`scripts/verify-staging-video-rls-storage.mjs`](../../scripts/verify-staging-video-rls-storage.mjs) | Anon storage deny; optional hosted POST (no signed URL in logs) |
| [`lib/verify-production-owner-readonly.mjs`](../../lib/verify-production-owner-readonly.mjs) | **No video probes** (B1 probe name = **producer beats**, not video) |
| [`npm run verify:private-media-delivery`](../../package.json) | Policy + canonical URL static tests for Production ref |

**Added locally (10S.10, not committed per phase boundary):**

| Artifact | Role |
|----------|------|
| [`lib/verify-production-video-readonly.mjs`](../../lib/verify-production-video-readonly.mjs) | Assessors + `runProductionVideoReadonlyVerifier` |
| [`lib/verify-production-video-readonly.test.mjs`](../../lib/verify-production-video-readonly.test.mjs) | Unit tests |
| [`scripts/verify-production-video-readonly.mjs`](../../scripts/verify-production-video-readonly.mjs) | Live runner (`VERIFY_BASE_URL` required) |
| `npm run verify:production-video-readonly` | Tests + runner |

**Live run (2026-12-17):** `B6` **PASS**; `B5` / `B1` **NOT_VERIFIED** (no `PRODUCTION_CLEAR_VIDEO_ID` / anon Supabase env).

---

## 3. B8 — owner upload / playback

### 3.1 Workflow (code)

| Step | Route / module | Mutations |
|------|----------------|-----------|
| Prepare upload | `POST /api/video-upload` (prepare) | **Signed upload URL**; auth + `requireBearerOnlyMatchingUserId` |
| Storage upload | Client → Supabase resumable | **Writes** `storage.objects` |
| Finalize / metadata | video-upload finalize paths | **INSERT/UPDATE** `public.videos` |
| Playback | `POST /api/videos/{id}/playback` | **No** catalog write; signed URL only |

### 3.2 Prerequisites

| Requirement | Notes |
|-------------|--------|
| Session | **Owner** or creator with `canAccessApp` (founding API gate — see [10S.3](./phase-10s3-staging-m1-entitlement-test.md)) |
| Browser / Studio | Artist upload UI or authenticated API sequence |
| Existing Production video | **None** — **cannot** complete B8 playback proof without **creating** catalog + Storage object |

### 3.3 Proposed fixture (authorization only — **not executed**)

| Item | Proposal |
|------|----------|
| **Write** | Owner publishes one **clear** test video (minimal MP4) via normal upload flow |
| **Use** | `clearId` for B5/B8 matrices |
| **Cleanup** | Delete `public.videos` row + Storage object under owner prefix; optional CDN purge (8J) |
| **Risk** | Public catalog visibility until moderation/delete; beta content policy |

**Without fixture:** B8 remains **NOT_VERIFIED**; bucket flip must not be signed off on video bytes alone.

---

## 4. Read-only verifier review

**`verify-production-owner-readonly` is GET-only** — it **cannot** host `POST /api/videos/.../playback`.

**Dedicated verifier:** implemented as §2.3 table (redacts `signedUrl`; distinguishes playback **API auth** from **byte** probes via separate `B5-playback-api` vs `B5-signed-video-bytes` rows).

**Static policy tests:** [`lib/video-private-bucket-policy.test.mjs`](../../lib/video-private-bucket-policy.test.mjs) already asserts Production ref blocks public URL synthesis.

---

## 5. Remaining acceptance criteria (Production)

| ID | Criterion | Status |
|----|-----------|--------|
| **B1** | Anon public **videos** URL denied after private | **Policy ready**; HTTP **NOT_VERIFIED** (no object path; bucket still public) |
| **B5** | Signed playback **200** + valid video | **BLOCKED** — **0** clear catalog rows |
| **B6** | Bad id **404** | **PASS** (live POST probe) |
| **B7** | Foreign pending deny | **NOT_VERIFIED** (no rows) |
| **B8** | Owner upload + play | **NOT_VERIFIED** (requires fixture) |
| **B12** | Signed TTL refresh | **NOT_VERIFIED** |
| **B15/B16** | Launch + identity | **PASS** historically ([10P](./phase-10p-production-video-policy-migration-result.md)); re-run at flip time |

**Also before flip:** Owner sign-off on **CDN** behavior ([10S.9](./phase-10s9-cdn-cache-and-production-private-media-readiness.md)); **songs** track separate ([10S.9](./phase-10s9-cdn-cache-and-production-private-media-readiness.md) §5.2).

---

## 6. Verdict

| Question | Answer |
|----------|--------|
| **Ready for B5/B8 testing?** | **Partially** — denial path (**B6**) and **code/RLS** ready; **no catalog id** for byte delivery |
| **Ready for `videos.public = false`?** | **No** |
| **Primary blocker** | **Zero** Production `public.videos` rows |
| **Secondary** | **B8** owner fixture; Production **B1/B5** HTTP matrix; optional **read-only** verifier script |

### Next safe steps (authorization-gated)

1. Owner publishes **one clear** Production video (B8 fixture) **or** imports an approved catalog row.  
2. Run B5/B1 matrix on **https://www.digitalmusicdatabase.com** with redacted logging.  
3. Re-run launch/identity; then owner **`videos.public = false`** SQL/dashboard only after B5/B8 pass.  

---

*End of Phase 10S.10.*