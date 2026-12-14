# Phase 8I — Supabase Support escalation (draft)

**Status:** Ready for dashboard submission — operational purge attempted via Storage API (see Phase 8J closure report). Support ticket **not** submitted (no authenticated CLI/dashboard session in automation).  
**Project:** Staging `jzlegcbotqfzevtczwhx`  
**Related:** [phase-8h-storage-direct-download-investigation.md](./phase-8h-storage-direct-download-investigation.md)

---

## Subject

CDN cache purge and invalidation policy after privatizing `videos` bucket (staging)

## Request summary

Please advise on the following for project ref **`jzlegcbotqfzevtczwhx`**, bucket **`videos`** (`storage.buckets.public = false`):

1. **CDN purge:** Purge edge-cached object bodies for paths under `/storage/v1/object/videos/{videos/*}` that were cached when the bucket or RLS allowed anonymous read.
2. **TTL:** What is the default cache TTL for previously public-cached video objects at the unified object route (`/storage/v1/object/{bucket}/{path}`)?
3. **Invalidation on privatization:** When `storage.buckets.public` changes from `true` to `false`, or when `storage.objects` RLS removes anonymous `SELECT`, does Supabase automatically invalidate existing CDN entries? If not, what is the recommended operational step?
4. **Prevention:** Recommended configuration to prevent stale cached responses for private-bucket authenticated routes after policy tightening.

## Sanitized evidence (Phase 8H)

| Condition | HTTP | `cf-cache-status` | Body |
|-----------|------|-------------------|------|
| Anon `GET` same object URL (no cache key change) | 200 | HIT | ~1.17 MB `video/mp4` |
| Anon `GET` with cache-busting query | 400 | BYPASS | JSON error |
| Anon `storage-js` `download(path)` | 200-class | (edge) | ~1.17 MB |
| Anon `download(path, { cacheNonce })` | error | origin | denied |
| PostgreSQL `SET ROLE anon` on `storage.objects` | — | — | 0 rows |

Origin authorization appears correct after RLS hardening; anonymous access succeeds only when Cloudflare serves a **HIT** on URLs cached under prior policy.

## Application mitigation (local, Phase 8I)

- Stop persisting new `/object/public/videos/` values in `videos.video_url` on staging.
- Catalog playback uses `POST /api/videos/:id/playback` (short-lived signed URLs).

## Contact / credentials

Do **not** include service-role keys, anon keys, or full object URLs in the ticket. Provide project ref and bucket name only; Support can use internal tools.

## Expected outcome

- Confirmed purge completed or purge procedure for staging `videos`.
- Documented TTL and invalidation behavior for future Production privatization.