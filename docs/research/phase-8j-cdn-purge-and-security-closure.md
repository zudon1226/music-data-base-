# Phase 8J — CDN purge and final video security closure

**Date:** 2026-12-14  
**Project:** Staging `jzlegcbotqfzevtczwhx` only  
**Prior:** Phase 8G (RLS), 8H (CDN cause), 8I (URL cleanup + escalation draft)

---

## 1. Escalation review (Phase 8I draft)

Checked [phase-8i-supabase-storage-cdn-support-escalation.md](./phase-8i-supabase-storage-cdn-support-escalation.md):

| Required element | Present |
|------------------|---------|
| Staging project ref `jzlegcbotqfzevtczwhx` | Yes |
| Private `videos` bucket | Yes (`public = false`) |
| Cache-busted / origin denied evidence | Yes |
| Bare URL CDN HIT + cached bytes | Yes |
| CDN purge request | Yes |
| TTL + invalidation behavior request | Yes |
| No credentials / full object paths | Yes |

Escalation text remains suitable for human submission if platform TTL policy answers are still needed.

---

## 2. Supabase Support submission

| Field | Value |
|-------|--------|
| **Submitted** | **No** (not claimed) |
| **Reason** | No authenticated Supabase account session available to automation: `supabase` CLI not installed; `npx supabase projects list` requires `supabase login` or `SUPABASE_ACCESS_TOKEN` (neither present). |
| **Intended route** | Supabase Dashboard → **Support** (organization owner): [https://supabase.com/dashboard/support/new](https://supabase.com/dashboard/support/new) (requires dashboard sign-in with org access to project `jzlegcbotqfzevtczwhx`). |
| **Alternative** | Owner runs `supabase login` locally, then can use dashboard or CLI for org operations. |
| **Case / reference number** | None |
| **Submission timestamp** | N/A |

---

## 3. Purge tracking

| Field | Value |
|-------|--------|
| **Method** | Storage API `storage.from('videos').purgeCache(objectPath)` using **server service role** (staging env only; credentials not logged). |
| **API response** | `{ "message": "success" }` |
| **Timestamp (UTC)** | ~2026-12-14T13:58:23Z (see `tmp/phase8j-cdn-closure/evidence.json`) |
| **Supabase Support response** | N/A (ticket not filed) |
| **Bucket-wide purge confirmed** | **Not claimed** — single known catalog probe object purged; other cached keys may exist until purged or TTL expires |
| **Operational confirmation** | **Verified** for probe object: bare anon URL no longer returns video bytes |

**Note:** `purgeCache` is documented on `@supabase/storage-js` for CDN invalidation per object path. Bucket-wide invalidation policy/TTL still best confirmed via Support for Production planning.

---

## 4. Before / after cache evidence (probe object, anon JWT)

Path identified only as hash prefix `9e223f25ceec` (full path not logged).

| Probe | Before purge | After purge |
|-------|----------------|-------------|
| Bare `GET /storage/v1/object/videos/{path}` | HTTP **200**, ~1,176,853 B, `cf-cache-status: **HIT**`, `video/mp4` | HTTP **400**, 88 B JSON, `cf-cache-status: **BYPASS**` |
| Cache-busted `GET` | HTTP **400**, BYPASS | HTTP **400**, BYPASS |
| `download()` default | ~1.17 MB (CDN) | Denied |
| `download({ cacheNonce })` | Denied (origin) | Denied (origin) |

Raw snapshot: `tmp/phase8j-cdn-closure/evidence.json` (sanitized).

---

## 5. Post-purge verification

| Script | Result | Notes |
|--------|--------|-------|
| `verify-staging-storage-cdn-cache-probe.mjs` | **PASS** | `cdn-plain-url-denied` **PASS** (was `cdn_stale_cache_risk`) |
| `verify-staging-video-rls-storage.mjs` | **PASS** | `failCount: 0`; origin cache-bust + `cacheNonce` |
| `verify-staging-video-playback-http.mjs` | **PASS** | Legacy public-style URL **400**; `POST /api/videos/:id/playback` **200**; signed HEAD `video/mp4` |

### Origin authorization

**PASS** — anon storage download denied at origin before and after; unchanged.

### Signed catalog playback

**PASS** — authorized staging playback route still issues short-lived signed URLs and returns playable MP4.

---

## 6. Remaining risks and blocked items

| Item | Status |
|------|--------|
| Other staging video objects still in CDN | **UNKNOWN** — only probe object purged via API; repeat `purgeCache` per object or request bucket-level guidance from Support |
| Supabase TTL / auto-invalidation on privatization | **BLOCKED** — Support ticket not submitted; no official TTL documented |
| Hold-video playback matrix | **BLOCKED** — no fixtures (`PHASE8D_PREVIEW_BASE_URL_unset`) |
| Production CDN / bucket policy | **Out of scope** (staging only) |
| Browser manual acceptance | **BLOCKED** — HTTP probes used instead |

---

## 7. Closure summary

| Goal | Result |
|------|--------|
| Stale CDN exposure on probe path | **Resolved (verified)** |
| Origin RLS / anon denial | **PASS** |
| App signed playback | **PASS** |
| Support case + bucket-wide purge attestation | **BLOCKED / pending owner** |
| Production security closure | **Not in scope** |

**Overall staging video security (probe + verifiers):** **PASS** for anonymous bare-URL access on tested object; **BLOCKED** on formal Support TTL documentation and full-bucket purge attestation.

---

## Boundaries observed

- Staging only; no Production deploy or DB/policy changes.
- No git commit or push.
- No credentials exposed in this document or evidence files.