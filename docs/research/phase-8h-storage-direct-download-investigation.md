# Phase 8H — Supabase Storage direct-download investigation

**Date:** 2026-12-14  
**Project:** Staging `jzlegcbotqfzevtczwhx` only  
**Context:** Phase 8G applied metadata + RLS + storage policy hardening; anon PostgreSQL `SELECT` on `storage.objects` returned 0 rows, yet anonymous `download()` and bare `GET /storage/v1/object/videos/{path}` sometimes returned **HTTP 200** and ~1.17 MB.

---

## Executive conclusion

**Cause (confirmed):** The HTTP 200 with full video bytes is predominantly **CDN edge cache (`cf-cache-status: HIT`)**, not a live authorization bypass against current RLS on the origin.

When the request **reaches origin** (cache bypass via query string, or `storage-js` `download({ cacheNonce })`), anonymous access is **denied** (`HTTP 400` / `Object not found`), consistent with:

- `storage.buckets.public = false` for `videos`
- PostgreSQL `SET ROLE anon` → 0 matching `storage.objects` rows
- Supabase documented private-bucket behavior ([Storage access control](https://supabase.com/docs/guides/storage/security/access-control))

**Residual risk:** Cached object bodies may remain downloadable at the **same URL** until CDN entries expire or are purged. This is a **cache invalidation / legacy public-cache** problem, not proof that origin still grants anon read after Phase 8G.

---

## 1. Endpoint comparison (same object, anon JWT)

Probe object: one `moderation_state = clear` row (video id prefix `d04872f4…`), path hash prefix `9e223f25ceec` (full path not logged).

Credentials: `apikey` + `Authorization: Bearer <anon JWT>` only (no user session, no service role).

| Route | Cache-bust query | Method | Status | Body size | `cf-cache-status` | Notes |
|-------|------------------|--------|--------|-----------|-------------------|--------|
| `/object/videos/{path}` | yes (`?_=…`) | GET | **400** | 88 B JSON | BYPASS | Origin denial |
| `/object/videos/{path}` | **no** | GET | **200** | 1,176,853 B | **HIT** | `content-type: video/mp4` |
| `/object/public/videos/{path}` | yes | GET | **400** | 98 B | BYPASS | Private bucket |
| `/object/public/videos/{path}` | no | GET | **400** | 98 B | BYPASS | |
| `/object/authenticated/videos/{path}` | yes | GET | **400** | 88 B | BYPASS | Legacy prefix; origin denial |
| `/object/authenticated/videos/{path}` | no | GET | **400** | 88 B | various | |

**storage-js** `from('videos').download(path)` (no options): **200-class success**, ~1.17 MB (hits CDN).  
**storage-js** `download(path, { cacheNonce: Date.now() })`: **error** `Object not found` (origin + RLS).

Evidence file: `tmp/phase8h-storage-investigation/endpoint-probes.json`.

---

## 2. Cache elimination

| Test | Result |
|------|--------|
| `fetch(..., { cache: 'no-store' })` **without** URL mutation | Still **200**, `cf-cache-status: HIT` |
| Unique query parameter on URL | **400**, `cf-cache-status: BYPASS` |
| `download({ cacheNonce })` | Denied at origin |
| `apikey` only vs Bearer anon vs no auth | Without cache HIT, all **400** on private routes |
| HEAD vs GET (cache-busted) | **400** JSON error bodies |

**Interpretation:** `no-store` on the client does not bypass Supabase/Cloudflare edge cache for this URL. A **different cache key** (query param / `cacheNonce`) forces origin evaluation.

---

## 3. Supabase documented behavior (mapping)

| Doc topic | Relevance |
|-----------|-----------|
| [Buckets — private](https://supabase.com/docs/guides/storage/buckets/fundamentals) | Downloads require JWT + RLS or signed URL. |
| [Access control](https://supabase.com/docs/guides/storage/security/access-control) | Private bucket: `download()` with JWT is policy-checked; public bucket URLs skip checks. |
| [Storage permissions](https://supabase.com/docs/guides/storage/security/permissions) | `download()` → `storage.object.get_authenticated` / `SELECT` on `storage.objects`. |
| [storage PR #542](https://github.com/supabase/storage/pull/542) | `/object/{bucket}/{path}` is the unified authenticated route; `/authenticated/` prefix is legacy. |

**Expected after RLS deny:** Origin returns error (observed **400** when not served from cache).  
**Unexpected:** Continued **200** only when `cf-cache-status: HIT` on URLs that were likely cacheable when policies/bucket were more permissive.

---

## 4. Application exposure (read-only)

| Location | Exposure |
|----------|----------|
| `lib/supabase-storage-upload.ts` — `buildVideoPublicStorageUrl()` | Builds `/storage/v1/object/public/videos/{path}` |
| `app/api/video-upload/route.ts` — `getPublicUrl()` | Persists **public** URL into `video_url` |
| `lib/desktop-video-upload-completion.ts` / `desktop-video-upload-runner.ts` | Public URL in upload completion payloads |
| `app/page.tsx` — `getVideoPublicUrlFromStoragePath()` | Client `getPublicUrl()` for playback resolution |
| `app/api/videos/route.ts`, `repair-urls`, `canonical-video.ts` | Public URL helpers / markers |
| PostgREST anon | `storage_path` on clear `videos` rows still readable (Phase 8G metadata policy) |
| Playback (staging Preview) | `POST /api/videos/:id/playback` — short-lived **signed** URL (service role after app auth) ✓ |

Stable **`/object/videos/{path}`** URLs can be constructed from leaked `storage_path` + project URL; they **must not** be treated as secret capabilities while CDN may still HIT.

---

## 5. Recommended mitigation (no implementation in this phase)

1. **Supabase Support — CDN purge:** Request purge/invalidate cached objects for bucket `videos` on `jzlegcbotqfzevtczwhx` after private bucket + RLS tightening; ask TTL/invalidation policy when `storage.buckets.public` flips false or RLS removes anon `SELECT`.
2. **App follow-up (future):** Stop writing `getPublicUrl()` into `video_url` for private buckets; use signed playback route only on staging/production catalog.
3. **Verification:** Treat anon download tests with `cacheNonce` (or cache-busting query) as the **authoritative** origin auth probe; bare URL tests measure **CDN stale risk**.
4. **Defense in depth:** Continue Phase 8G metadata restrictions; assume paths may be known.

### Sanitized Supabase Support escalation (draft)

> Project ref: `jzlegcbotqfzevtczwhx`  
> Bucket: `videos`, `public = false` in `storage.buckets`.  
> After tightening `storage.objects` RLS, `SET ROLE anon` returns 0 rows for known object names, and `createSignedUrl` as anon fails.  
> However, `GET /storage/v1/object/videos/{object}` with anon JWT returns **200** and full `video/mp4` body when `cf-cache-status: HIT`; the same URL with a cache-busting query returns **400**.  
> `storage-js` `download(path)` succeeds without `cacheNonce` but fails with `{ cacheNonce }`.  
> Please confirm whether edge cache can retain object bodies across private-bucket/RLS changes, and how to purge or disable caching for authenticated object routes on private buckets.

---

## 6. Test results (PASS / FAIL / BLOCKED)

| Check | Result |
|-------|--------|
| Origin anon denied (cache-busted HTTP GET) | **PASS** |
| Origin anon denied (`download` + `cacheNonce`) | **PASS** |
| PostgreSQL anon `SELECT` 0 rows | **PASS** |
| Anon signed URL creation | **PASS** (denied) |
| Anon bucket list | **PASS** (empty) |
| Bare URL / default `download()` (CDN HIT) | **FAIL** (CDN stale-cache risk until purge; origin auth **PASS**) |
| Hold-video routes | **BLOCKED** (no fixtures) |
| Administrator live probe | **BLOCKED** (no admin test creds) |

---

## 7. Regression script

`scripts/verify-staging-storage-cdn-cache-probe.mjs` — staging-only; compares CDN-hit vs cache-bust vs `cacheNonce` (no secrets logged). **Exit 0** when origin denies; logs `tier: cdn_stale_cache_risk` when edge still serves bytes.

`scripts/verify-staging-video-rls-storage.mjs` — anon download probe now uses **cache-bust + `cacheNonce`** (authoritative origin check).

---

## Boundaries observed

- Staging read-only except prior Phase 8G policies (unchanged in this phase).
- No Production, deploy, commit, or new migrations.
- No object deletion.