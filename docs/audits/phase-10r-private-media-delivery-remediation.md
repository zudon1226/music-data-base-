# Phase 10R — Private media delivery code remediation

**Prepared (UTC):** 2026-12-16T18:22:00Z  
**Baseline:** [phase-10q-production-bucket-privacy-final-preflight.md](./phase-10q-production-bucket-privacy-final-preflight.md)  
**Git branch:** `fix/phase-10r-private-media-delivery` (WIP clone `music-data-base-/`; unrelated local changes **not** staged)

**Boundary:** Application code + tests only. **No** Production DB writes, bucket flags, Storage policies, migrations, env changes, or deploy.

**Android / Google Play:** **on hold**.

---

## Verdict: **READY FOR REVIEW** (code + tests); **BLOCKED** on Production deploy + bucket flags until owner authorization

---

## 1. Scope implemented

### 1.1 Video

| Item | Change | File(s) |
|------|--------|---------|
| Legacy `video_url` public delivery | Private-mode public Supabase URLs no longer resolve to playable URLs | `lib/canonical-video.ts` |
| Queue public fallback | Skip public video URLs and `publicUrlFromStoragePath` when private | `lib/desktop-media-queue.ts` |
| Video list recovery rows | Do not synthesize public `video_url` when private | `app/api/videos/route.ts` |
| Signed playback | **Unchanged** — `POST /api/videos/[id]/playback` + client in `app/page.tsx` | existing |

### 1.2 Audio

| Item | Change | File(s) |
|------|--------|---------|
| Unsafe public blob fallback | Removed on locked refs; service `download` only | `app/api/audio/route.ts` |
| Private bucket policy module | Same refs as video (staging + Production) | `lib/song-private-bucket-policy.ts` |
| Upload persistence | Empty `audio_url` when private; relaxed metadata validation | `app/api/upload-audio/route.ts`, `app/page.tsx` |
| Player URL | `/api/audio?…` always when `storage_path` known; block raw public `audio_url` | `lib/desktop-media-queue.ts`, `app/page.tsx` `getAudioPlaybackUrl` |
| Public URL detection | `isPermanentPublicSongStorageUrl` | `lib/song-storage-path.ts` |

### 1.3 Tests

| Script | Purpose |
|--------|---------|
| `lib/private-media-delivery.test.mjs` | Queue, canonical, audio route, ringtone independence |
| `lib/video-private-bucket-policy.test.mjs` | Updated — legacy public `video_url` → `""` when private |
| `lib/supabase-runtime-public-urls.test.mjs` | Queue URLs → `/api/audio?` on locked refs |
| `npm run verify:private-media-delivery` | Wired in `package.json` |
| `npm run verify:media-download` | **PASS** (static contracts) |

**Verification run (local):**

| Command | Exit |
|---------|------|
| `node lib/private-media-delivery.test.mjs` | **0** |
| `node lib/video-private-bucket-policy.test.mjs` | **0** |
| `node lib/supabase-runtime-public-urls.test.mjs` | **0** |
| `npm run verify:media-download` | **0** |
| `npx tsc --noEmit` | **0** |

---

## 2. Remaining public URL dependencies (inventory)

| Location | Symbol / pattern | Safe if `videos` private? | Safe if `songs` private? | Notes |
|----------|------------------|---------------------------|--------------------------|--------|
| `app/api/videos/[id]/playback/route.ts` | `createSignedUrl` | **Yes** | N/A | Authorized delivery |
| `app/api/videos/[id]/download/route.ts` | service `download` | **Yes** | N/A | Attachment stream |
| `app/page.tsx` | `POST …/playback` client | **Yes** | N/A | Requires deploy |
| `app/api/audio/route.ts` | service `download` | N/A | **Yes** | No public fetch on locked refs |
| `app/api/songs/[id]/download/route.ts` | service `download` | N/A | **Yes** | |
| `app/page.tsx` | `getAudioPlaybackUrl` → `/api/audio` | N/A | **Yes** | Legacy DB `audio_url` public links ignored when private |
| `lib/buildSongPublicUrl` | URL builder | N/A | **Parse only** | Still used for legacy path extraction; not primary playback on locked refs |
| `app/api/audio/route.ts` | public HTTP fallback | N/A | **Yes** (disabled on locked refs) | Other project refs only |
| `app/api/upload-audio/route.ts` | `getPublicUrl` | N/A | **Yes** (returns `""` when private) | |
| `lib/supabase-storage-upload.ts` | `buildVideoPublicStorageUrl` | **Parse / non-persist** | N/A | Synthesis gated by policy |
| `app/api/videos/repair-urls/route.ts` | public URL probes | **Yes** (skipped in private mode) | N/A | |
| `app/api/videos/route.ts` | `getSupabaseVideoPublicUrl` | **Yes** (gated) | N/A | Recovery rows get empty `video_url` |
| `app/page.tsx` | legacy `getPublicUrl` / video path helpers | **Conditional** | N/A | Signed client path required at runtime |
| `lib/desktop-media-queue.ts` | `publicUrlFromStoragePath` | **Unused** for songs/videos on locked refs | **Unused** | Other buckets unchanged |
| `app/api/ringtones/download/[ticket]/route.ts` | `RINGTONE_STORAGE_BUCKETS` | **Independent** | **Independent** | No `songs`/`videos` bucket |
| `lib/ringtone-jobs.ts` | reads `songs` via service role | N/A | **Yes** | Processing, not public URL |
| Producer beats `audio_url` | DB + upload paths | N/A | **Conditional** | May still store public URLs until beat upload aligned with §3.1 P2 in 10Q |
| External CDN / third-party URLs | non-Supabase `https://` | **Yes** | **Yes** | Unchanged |

### 2.1 Bucket-private readiness summary

| Bucket | Code ready @ this branch? | Blocker before flag flip |
|--------|---------------------------|---------------------------|
| **`videos`** | **Yes** (signed playback + no canonical public fallbacks on locked refs) | Deploy this branch to Production; owner matrix [10Q §4](./phase-10q-production-bucket-privacy-final-preflight.md) |
| **`songs`** | **Mostly yes** (playback via `/api/audio`; uploads persist empty `audio_url`) | Deploy; smoke entitled clear-catalog songs; legacy rows with only public `audio_url` and no `storage_path` may still fail until backfill |

---

## 3. Authorization model (unchanged intent)

- **Catalog metadata:** `public.videos` / `public.songs` RLS + moderation guards ([10P](./phase-10p-production-video-policy-migration-result.md), existing song policies).
- **Video bytes:** `evaluateVideoSignedPlaybackAccess` + `createSignedUrl` (TTL `VIDEO_PLAYBACK_SIGNED_URL_TTL_SECONDS`).
- **Song bytes:** `evaluateSongAudioPlaybackAccess` + service-role `storage.download` in `/api/audio`.
- **Downloads:** `authorizeMediaDownload` + stream routes (no signed redirect).

---

## 4. Files touched (10R only — for staging/commit boundary)

**New**

- `lib/song-private-bucket-policy.ts`
- `lib/private-media-delivery.test.mjs`
- `docs/audits/phase-10r-private-media-delivery-remediation.md`

**Modified (remediation)**

- `lib/song-storage-path.ts`
- `lib/canonical-video.ts`
- `lib/desktop-media-queue.ts`
- `app/api/audio/route.ts`
- `app/api/upload-audio/route.ts`
- `app/api/videos/route.ts`
- `app/page.tsx` (upload + `getAudioPlaybackUrl` only)
- `lib/video-private-bucket-policy.test.mjs`
- `lib/supabase-runtime-public-urls.test.mjs`
- `package.json` (`verify:private-media-delivery` only in 10R intent)

**Explicitly not part of 10R:** billing, ringtone checkout, launch, support, migrations, other WIP on `main`.

---

## 5. Recommended next steps (owner)

1. Review diff on `fix/phase-10r-private-media-delivery`; merge/deploy to Production (**not** done in 10R).
2. Run [10Q](./phase-10q-production-bucket-privacy-final-preflight.md) §4 acceptance matrix post-deploy.
3. Authorize `videos.public = false`, verify, then `songs.public = false` (future **10S** execution phase).
4. Optional: producer-beat upload `audio_url` alignment; legacy URL backfill.

---

## Safety attestation

No Production infrastructure changes. WIP preserved on branch; only remediation files listed above are intended for commit review.