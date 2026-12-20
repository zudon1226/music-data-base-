# Phase 10R.3 — Producer-beat private audio delivery remediation

**Audited (UTC):** 2026-12-16T18:45:00Z  
**Branch:** `fix/phase-10r-private-media-delivery`  
**Base commit:** `bd95912` (Phase 10R) — **10R.3 changes uncommitted**  
**Production deploy (live):** `32c1a6e` — **no deploy in this phase**  
**Supabase:** Production `aehuszoadgqtbkxsliyy`, Staging `jzlegcbotqfzevtczwhx` — **no DB / Storage / policy writes**

---

## 1. Objective

Remove producer-beat marketplace and sales catalog dependence on **public** `audio_url` / storage URLs for Production and staging locked refs before `songs.public = false`.

---

## 2. Changed files (10R.3 scope only)

| File | Change |
|------|--------|
| `lib/catalog-audio-delivery-url.ts` | **New** — `buildCatalogAudioApiDeliveryUrl`, beat helper, client path validation; no permanent public songs URL when private playback required |
| `lib/producer-beat-audio-metadata.ts` | **New** — trusted `audio_url` / `storage_path` from linked `songs` row |
| `lib/catalog-audio-download-client.ts` | **New** — browser fetch of `/api/audio` with session bearer (vault download) |
| `lib/producer-beat-private-delivery.test.mjs` | **New** — regression tests |
| `app/api/producers/route.ts` | `upsert-beat` loads song row, `resolveTrustedProducerBeatAudioFields`, persists trusted fields |
| `lib/sales-catalog.ts` | `downloadUrl` via catalog delivery helpers (song + beat) |
| `app/page.tsx` | `getMarketplaceDownloadUrl`, vault download, beat playback guard via `getAudioPlaybackUrl` |
| `package.json` | `verify:private-media-delivery` chains `producer-beat-private-delivery.test.mjs` |

**Not modified for 10R.3:** ringtone routes, `/api/audio` guard logic, billing/launch WIP (preserved unstaged elsewhere).

---

## 3. Server-side trust model (producer uploads)

1. Client must send a real `songId` for the uploaded beat audio (same pipeline as song upload).
2. `upsert-beat` loads `songs.id, user_id, storage_path, audio_url` and requires `user_id === producerUserId`.
3. `validateClientStoragePathAgainstSong` ensures optional client `storagePath` matches authoritative song metadata (folder-style paths).
4. Persisted beat `storage_path` = trusted path; on locked refs `audio_url` cleared via `persistedAudioUrlForPrivateBucket()` (aligned with 10R upload persistence).
5. Client `audioUrl` is **not** written to `producer_beats` except as validated input to path checks — never trusted as the byte source.

---

## 4. Delivery and authorization behavior

| Surface | Delivery | Authorization |
|---------|----------|----------------|
| Marketplace cart / vault `downloadUrl` | `/api/audio?path=…&songId=…` when private songs bucket required | Vault download: same-origin `fetch` + bearer; bytes from `GET /api/audio` |
| Marketplace beat playback | `getAudioPlaybackUrl` → `/api/audio` when `storagePath` resolvable | Same as catalog playback |
| Sales catalog resolution | Server-built `downloadUrl` only (no `audio_url \|\| storage_path` strings) | Checkout still server-priced; stored purchase rows inherit API URLs |
| `GET /api/audio` | Service-role `storage.download` on `songs` bucket (no public fetch on locked refs) | `resolveAudioPlaybackViewer` + `evaluateSongAudioPlaybackAccess` (catalog moderation + owner/admin); **not** sales purchase entitlement |

**Follow-up (10R.4):** Purchase-bound downloads moved to `GET /api/sales/download` — see [10R.4](./phase-10r4-sales-download-entitlement.md).

**Ringtone:** Independent ticketed `/api/ringtones/download/*` — verified untouched in tests.

---

## 5. Public URL fallback audit

| Context | Public URL returned? |
|---------|---------------------|
| `buildCatalogAudioApiDeliveryUrl` on `aehuszoadgqtbkxsliyy` / `jzlegcbotqfzevtczwhx` | **No** — only `/api/audio?…` (legacy public `audio_url` may still **derive** `path` param, not returned as URL string) |
| Untrusted CDN / arbitrary `https` on locked refs | **No** — empty string |
| Non-locked Supabase project refs | Legacy `https` or `/api/audio` per existing policy |
| `resolveAudioDownload` in `/api/audio` | Public `fetch` only when `!isPrivateSongsBucketPlaybackRequired()` |

---

## 6. Legacy reconciliation

| Case | Behavior |
|------|----------|
| Song/beat row with `storage_path` + redundant public `audio_url` | Delivery via `/api/audio` using path |
| Beat/song with **only** permanent public `audio_url` (no column path) | Path extracted for API delivery; DB should still be reconciled to persist `storage_path` (optional SQL — out of scope) |
| Beat with no path and no extractable songs URL | `upsert-beat` **400**; marketplace download URL **empty** |

Production data (10R.2): **1** song with path + public URL — **compatible**.

---

## 7. Verification (this phase)

| Command | Result |
|---------|--------|
| `node lib/producer-beat-private-delivery.test.mjs` | **PASS** |
| `npm run verify:private-media-delivery` | **PASS** |
| `npm run verify:media-download` | **PASS** (`PAID_LISTENER_MEDIA_DOWNLOAD_FAILS=0`) |
| `node scripts/verify-sales-license-auth.mjs` | **PASS** (`SALES_LICENSE_AUTH_FAILS=0`) |
| `npx tsc --noEmit` | **PASS** |
| ESLint (`lib/*` + `producers` + `sales-catalog`, excludes `page.tsx` chrome) | **0 errors** (2 pre-existing warnings in `producers/route.ts`) |

---

## 8. Remaining risks

1. **Sales purchase vs playback** — catalog API URLs do not encode purchase entitlement (§4).
2. **Deploy gap** — Production still `32c1a6e` without 10R or 10R.3.
3. **Bucket flags** — `songs` / `videos` still `public: true` until owner **10S** after deploy + matrix.
4. **Uncommitted boundary** — 10R.3 must be committed separately from unrelated WIP (billing, launch, support).

---

## 9. Safety attestation

- **No** commit, push, merge, or deploy  
- **No** Production or staging database writes  
- **No** Storage object operations or bucket policy changes  
- **No** credentials or signed URLs in docs or tests  

**Verdict:** Code remediation **READY FOR REVIEW** on branch; **songs bucket privacy** still requires **10R + 10R.3 deploy** and owner **10S** flag flip after live verification.