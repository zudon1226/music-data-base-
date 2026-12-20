# Phase 10S.1 — Private bucket readiness audit (read-only)

**Prepared (UTC):** 2026-12-17  
**Production Supabase:** `aehuszoadgqtbkxsliyy`  
**Production app SHA (deployed):** `e541e7eb5f447c53bd8a9de50484bb807ae616c0` ([10R.40 merge](phase-10r24-production-deployment-verification.md))  
**Owner acceptance:** [phase-10r44-production-owner-acceptance-and-m2-investigation.md](./phase-10r44-production-owner-acceptance-and-m2-investigation.md) — **FAILS=0**, **NOT_VERIFIED=3**  
**Continues:** [phase-10q-production-bucket-privacy-final-preflight.md](./phase-10q-production-bucket-privacy-final-preflight.md), [phase-10r5-consolidated-private-media-release-review.md](./phase-10r5-consolidated-private-media-release-review.md)

**Known Production Storage (owner):** `songs` and `videos` bucket flags remain **`public: true`** until authorized **10S** execution. **Ringtone** buckets (`ringtone-*`, `ringtone-downloads`, etc.) are **out of scope** for this flip.

**Method:** Static repository trace, existing unit tests, prior audits. **No** bucket `UPDATE`, SQL DML, purchases, Storage writes, deploy, or credential handling.

**Legend:** **PASS** | **FAIL** | **READY** | **NOT_VERIFIED** | **BLOCKED**

---

## Executive summary

| Bucket | Code readiness (private ref locked) | Production flip readiness | Primary blockers |
|--------|-------------------------------------|---------------------------|------------------|
| **`videos`** | **READY** | **CONDITIONALLY READY** | **0** catalog videos for live signed-playback proof; residual `getPublicUrl` helpers in `app/page.tsx` (probe-only when signed client enabled) |
| **`songs`** | **CONDITIONALLY READY** | **NOT READY** for owner sign-off | Legacy `audio_url` / path gaps; producer-beat persisted URLs; **M2** `purchase_history` read instability ([10R.44](./phase-10r44-production-owner-acceptance-and-m2-investigation.md)); entitlement path must stay **before** Storage I/O |

**Recommended sequence (unchanged from 10Q):** deploy remains on `e541e7e` → optional code hardening → **`videos.public = false`** first → verify video matrix → **`songs.public = false`** after sales/beat/M2 confidence → verify song matrix.

---

## 1. Policy and configuration (code)

| Module | Role |
|--------|------|
| `lib/song-private-bucket-policy.ts` | Production + staging preview refs → **`isPrivateSongsBucketPlaybackRequired()`**; empty persisted `audio_url` on upload |
| `lib/video-private-bucket-policy.ts` | Same refs → **`isPrivateVideosBucketPlaybackRequired()`**, **`maySynthesizePublicPlaybackUrlFromStoragePath()`** |
| `lib/video-playback-staging-server.ts` | **`POST /api/videos/{id}/playback`** gate + signed URL TTL |
| `lib/video-signed-playback-client.ts` | Browser enables signed catalog video path on locked refs |

**Verdict:** **PASS** — app **already assumes** private-bucket delivery on `aehuszoadgqtbkxsliyy` regardless of current bucket `public` flag.

---

## 2. Inventory — songs bucket

### 2.1 Authorized byte delivery (should survive `public = false`)

| Path | File | Auth / entitlement | Method |
|------|------|-------------------|--------|
| Catalog playback | `app/api/audio/route.ts` | `evaluateSongAudioPlaybackAccess` + moderation | Service-role `storage.download` via `lib/song-audio-storage-download.ts` |
| Sales / marketplace download | `app/api/sales/download/route.ts` | `authorizeSalesCatalogDownload` → `purchase_history` | Same `resolveSongAudioStorageDownload` after entitlement |
| Song attachment download | `app/api/songs/[id]/download/route.ts` | Authenticated route | Service `download` stream |
| Producer beat underlying song | `app/api/producers/route.ts` | Creator + linked `songs` row | Upload to `songs`; playback should use `/api/audio` ([10R.3](./phase-10r3-producer-beat-private-delivery-remediation.md)) |
| Ringtone source | `app/api/ringtones/*` | Separate buckets | **Does not** use `songs`/`videos` delivery for ticket bytes ([10R.44](./phase-10r44-production-owner-acceptance-and-m2-investigation.md) ringtone isolation) |

### 2.2 URL construction and client surfaces

| ID | Location | Behavior on locked Production ref | Break if private? |
|----|----------|-----------------------------------|-------------------|
| S-A | `lib/catalog-audio-delivery-url.ts` | **`/api/audio?path=&songId=`** only; ignores permanent public `audio_url` | **PASS** |
| S-B | `app/page.tsx` `getAudioPlaybackUrl` | Prefers `storage_path` → `/api/audio`; blocks raw public `songs` URL when private | **PASS** if `storage_path` present |
| S-C | `lib/desktop-media-queue.ts` `resolveSongPlayableUrl` | Skips public HTTP; builds `/api/audio` | **PASS** |
| S-D | `lib/song-audio-storage-download.ts` | **`download()`** first; HTTP `/object/public/songs/` only if **`!isPrivateSongsBucketPlaybackRequired()`** | **PASS** (no public fallback on Production ref) |
| S-E | `app/api/upload-audio/route.ts` | `resolvePersistedAudioUrlForUpload` → empty `audio_url` when private | **PASS** for new rows |
| S-F | `app/page.tsx` audio upload fallback | May call `buildSongPublicUrl` then **clears** `publicUrl` when private (lines ~14304–14343) | **PASS** persistence; transient public URL in memory only |
| S-G | `lib/song-storage-path.ts` `buildSongPublicUrl` | Still defined | **Unused** for playback on locked ref if callers honor policy |
| S-H | `lib/sales-vault-download-url.ts` | Rejects stored URLs containing `/object/public/songs/` | **PASS** |
| S-I | Legacy rows | `audio_url` only, no `storage_path` | **FAIL** playback when public URL dies |
| S-J | `producer_beats.audio_url` | Persisted client URL ([10R.2](./phase-10r2-producer-beat-and-legacy-song-audit.md)) | **FAIL** if UI plays raw URL without `/api/audio` |

### 2.3 Remaining `/object/public/songs` references (non-ringtone)

- **Tests / audits / static hygiene** — expected.
- **`lib/song-storage-path.ts`, `app/api/platform/storage-cleanup/route.ts`** — parsing admin URLs, not catalog playback.
- **No** `fetchPublicSongBlob` in `app/api/audio/route.ts` (removed in 10R; asserted in `lib/private-media-delivery.test.mjs`).

**Songs verdict:** **CONDITIONALLY READY** — primary listener/creator flows use **`/api/audio`** + service download. **BLOCKERS:** legacy/producer URL rows, **marketplace entitled download** gated on **`purchase_history`** (see §5), and Production proof that **service-role `download`** succeeds when bucket flag flips (staging scripts exist; Production HTTP not run here).

---

## 3. Inventory — videos bucket

### 3.1 Authorized byte delivery

| Path | File | Auth | Method |
|------|------|------|--------|
| Catalog playback | `app/page.tsx` + `lib/video-signed-playback-client.ts` | `POST /api/videos/{id}/playback` | `createSignedUrl` after `evaluateVideoSignedPlaybackAccess` |
| Playback API | `app/api/videos/[id]/playback/route.ts` | Same | Service-role signed URL |
| Download | `app/api/videos/[id]/download/route.ts` | Authenticated | Service `download` stream |
| Upload | `app/api/video-upload/route.ts`, `lib/supabase-storage-upload.ts` | Creator | Signed upload; **`persistedVideoUrlForPrivateBucket()`** empty on locked ref |
| List API | `app/api/videos/route.ts` | Catalog | Uses `getVideoPlaybackUrl`; **no** public synthesis when `!maySynthesizePublicPlaybackUrlFromStoragePath()` |

### 3.2 Residual public-URL dependencies

| ID | Location | Risk when private |
|----|----------|-------------------|
| V-A | `lib/canonical-video.ts` | Public synthesis **disabled** on locked ref → empty canonical URL → client **must** use signed playback | **PASS** (by design) |
| V-B | `lib/desktop-media-queue.ts` `resolveVideoPlayableUrl` | Skips `isPublicSupabaseVideoUrl`; no `publicUrlFromStoragePath` when private | **PASS** |
| V-C | `app/page.tsx` `getVideoPublicUrlFromStoragePath` | `supabase.storage.getPublicUrl` — used in **codec probe fallback** only when **signed client disabled** (`~2703–2706`) | **Low** on Production (signed client **enabled**) |
| V-D | `app/api/videos/repair-urls/route.ts` | Builds public URLs for repair probes | **Skipped** when private mode (per 10Q/10H) |
| V-E | `lib/supabase-storage-upload.ts` `buildVideoPublicStorageUrl` | Upload metadata helper | Not used as durable playback when private |

**Videos verdict:** **READY** (code). **Production flip:** **CONDITIONALLY READY** — post-10P RLS/policy bundle assumed; **NOT_VERIFIED** end-to-end until a **clear** catalog video exists for B5/B8 matrix ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md) §4).

---

## 4. Cross-cutting paths (queue, player, admin, licenses)

| Surface | Songs | Videos | Notes |
|---------|-------|--------|-------|
| **Global player** (`app/page.tsx`) | `getAudioPlaybackUrl` → `/api/audio` | Signed URL fetch + `getCanonicalVideoPlaybackUrl` | `isPublicAudioUrl` accepts `/api/audio?` |
| **Media queue** (`lib/desktop-media-queue.ts`) | §2.2 S-C | §3.2 V-B | Persisted queue JSON may hold stale HTTP URLs until re-resolve |
| **Moderation** | `lib/audio-playback-guard.ts` | `lib/video-playback-access.ts` | Fail-closed 404 on non-clear catalog |
| **Licenses / PDF** | `lib/license-pdf-entitlement.ts` | N/A | Paid rows bound to `purchase_history.id` — metadata only |
| **Sales vault URLs** | `lib/sales-vault-download-url.ts` | — | Maps to `/api/sales/download` |
| **Admin / PCC** | Metadata SELECT on `songs`/`videos` | Same | No anon Storage URLs required |

---

## 5. M2 / `purchase_history` vs Storage (10R.44 linkage)

Owner **M2 NOT_VERIFIED** (`503` + **`SALES_STORAGE_UNAVAILABLE`**) occurs in **`authorizeSalesCatalogDownload`** when the **`purchase_history` SELECT** errors with a classified message — **before** any `songs` Storage download ([10R.44](./phase-10r44-production-owner-acceptance-and-m2-investigation.md) §4).

| Implication for 10S |
|---------------------|
| Flipping **`songs.public`** does **not** fix M2. |
| **`GET /api/sales/download`** entitled/unentitled probes remain **NOT_VERIFIED** until `purchase_history` reads reliably return **403** / empty rows. |
| **M1** entitled download proof still requires a **completed** purchase row (any environment). |

**Classification:** **BLOCKER** for marketplace **acceptance**, not necessarily for **anonymous catalog `/api/audio`** playback.

---

## 6. Staging fixtures for M1 (without Production purchases)

| Approach | Feasibility | Notes |
|----------|-------------|-------|
| **Production purchase** | **Out of scope** | Beta locks; owner policy |
| **Staging `purchase_history` seed** | **Feasible** | On `jzlegcbotqfzevtczwhx`, insert **completed** row for known staging song/beat + owner session → `GET /api/sales/download` → proves **M1** path without Production checkout |
| **`scripts/verify-sales-license-auth.mjs`** | **Mutating** (POST cart/checkout/licenses) | **Do not** run on Production; staging-only with explicit authorization |
| **Unit / mock tests** | **Already** | `lib/verify-production-owner-readonly.test.mjs`, `lib/sales-download-entitlement.test.mjs` |

**Recommendation:** Add a **staging-only** read-only verifier extension or documented SQL seed + owner GET probe in a future **10S.2** run — **not executed** in 10S.1.

---

## 7. Existing tests (run 2026-12-17)

```bash
npm run verify:private-media-delivery   # PASS (all 7 modules)
node lib/verify-production-owner-readonly.test.mjs   # PASS
npx tsc --noEmit   # PASS
```

| Test module | Covers |
|-------------|--------|
| `lib/private-media-delivery.test.mjs` | Locked-ref queue URLs, `/api/audio` route, no songs in ringtone ticket, signed video playback route, storage-download gating |
| `lib/video-private-bucket-policy.test.mjs` | Production/staging ref policy |
| `lib/producer-beat-private-delivery.test.mjs` | Beat/marketplace `/api/audio` helpers |
| `lib/sales-download-entitlement.test.mjs` | Entitlement pure logic + **`purchase_history`** 503 classification source order |
| `lib/sales-vault-download-url.test.mjs` | No public song URLs in vault remap |
| `scripts/verify-staging-video-rls-storage.mjs` | Staging **videos** anon/user download matrix (**not** run in 10S.1) |
| `scripts/verify-staging-video-playback-http.mjs` | Staging playback HTTP (**not** run in 10S.1) |

### 7.1 Missing staging tests (recommended matrix)

| ID | Scenario | Bucket | Expected |
|----|----------|--------|----------|
| ST-1 | Anon `GET /storage/v1/object/public/songs/{path}` | songs | **403/404** after private |
| ST-2 | Anon `GET /storage/v1/object/public/videos/{path}` | videos | **403/404** after private |
| ST-3 | Anon `GET /api/audio?songId&path` clear song | songs | **200** audio |
| ST-4 | Owner `GET /api/sales/download` non-entitled | songs | **403** `PURCHASE_REQUIRED` |
| ST-5 | Owner `GET /api/sales/download` completed purchase | songs | **200** bytes (M1) |
| ST-6 | `POST /api/videos/{id}/playback` clear video | videos | **200** + signed URL |
| ST-7 | Service-role `storage.download` same path as `/api/audio` | songs | **200** (infra) |
| ST-8 | Producer beat marketplace card play | songs | **`/api/audio`** only |
| ST-9 | Ringtone ticket download | ringtone-* | **200** unchanged |

Fork patterns from `scripts/verify-staging-video-rls-storage.mjs` for **songs** anon read after flip.

---

## 8. Blockers and remediation requirements

### 8.1 Must resolve or accept before `songs.public = false`

1. **M2 / `purchase_history`** — diagnose classified 503 on Production (logs); optional narrow error classifier in `lib/sales-download-entitlement.ts` (**separate PR**).
2. **Legacy song rows** — ensure every playable row has **`storage_path`** (Production volume low per [10R.2](./phase-10r2-producer-beat-and-legacy-song-audit.md)).
3. **Producer beats** — enforce `/api/audio` / `buildBeatCatalogAudioDeliveryUrl` at all marketplace UI play/download surfaces ([10R.3](./phase-10r3-producer-beat-private-delivery-remediation.md)).
4. **Post-flip HTTP proof** — ST-1, ST-3, ST-4 on Production or staging with parity.

### 8.2 Recommended before `videos.public = false`

1. Publish at least one **clear** Production video for signed-playback verification.
2. Remove or gate **`getVideoPublicUrlFromStoragePath`** probe fallback when signed client enabled (cosmetic/hygiene).

### 8.3 Explicit non-blockers

- Ringtone pipelines (**independent** buckets).
- Public **catalog metadata** (`public.songs` / `public.videos` SELECT) — unchanged by bucket flag.
- **`/api/audio`** for clear catalog — already owner-acceptance **PASS** (A1).

---

## 9. Rollback plan

| Step | Action |
|------|--------|
| R1 | `UPDATE storage.buckets SET public = true WHERE id IN ('songs','videos');` (owner SQL/dashboard) |
| R2 | Redeploy prior Production SHA if app regression suspected |
| R3 | Re-run owner `verify:production-owner-acceptance` (GET-only) + launch probe |
| R4 | Document anon public-URL behavior restored (temporary elevation risk) |

**No** schema migration rollback required for bucket flags alone.

---

## 10. Production acceptance criteria (after authorized bucket flip)

Extend [10Q](./phase-10q-production-bucket-privacy-final-preflight.md) matrix **B1–B16** plus:

| ID | Criterion |
|----|-----------|
| P-A | `verify:production-owner-acceptance` → **FAILS=0** |
| P-B | **B2** anon public **songs** URL denied |
| P-C | **B1** anon public **videos** URL denied |
| P-D | **B9** `/api/audio` clear song **200** |
| P-E | **B5** signed video playback **200** (when catalog row exists) |
| P-F | **M2** → **PASS** (`403`) or documented infra **NOT_VERIFIED** only |
| P-G | Ringtone **B14** unchanged **200** |
| P-H | Launch **60/60** + identity ref |

---

## 11. Phase 10S.1 verdict (superseded detail — see 10S.2–10S.4)

| Item | Result |
|------|--------|
| Repository trace | **Complete** (read-only) |
| Tests executed locally | **PASS** (`verify:private-media-delivery`, `tsc`) |
| Production changes | **None** |

### 11.1 Readiness verdicts after staging evidence (10S.4)

| Bucket | Production flip readiness | Primary gap |
|--------|---------------------------|-------------|
| **`videos`** | **CONDITIONALLY READY** | Production **B5/B8** + clear catalog row; staging **B1/B5 PASS** ([10S.4](./phase-10s4-private-media-readiness-gaps.md)) |
| **`songs`** | **NOT READY** (migration **prepared**, not applied) | Anon **`/object/songs/*`** still **200** on staging until [10S.5](./phase-10s5-songs-bucket-policy-remediation-preflight.md) apply; **M2** separate from bucket ([10S.4](./phase-10s4-private-media-readiness-gaps.md) §6) |

**Staging executed:** [10S.2](./phase-10s2-staging-private-media-validation.md) · M1 [10S.3](./phase-10s3-staging-m1-entitlement-test.md) · gap closure [10S.4](./phase-10s4-private-media-readiness-gaps.md).

---

*End of Phase 10S.1.*