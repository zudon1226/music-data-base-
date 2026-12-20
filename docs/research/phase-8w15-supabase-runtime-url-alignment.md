# Phase 8W.15 — Supabase runtime URL alignment audit

**Audit time (UTC):** 2026-12-15  
**Host:** Linux Mint 22.3 (`x86_64`) — Mac/iOS **BLOCKED**  
**Baseline:** `eccc4fae7bd0a10328a59f272a3d79e665f9172d` on `main` (= `origin/main`)  
**Authorization:** No commit, push, deploy, Production DB access, or paid enablement

---

## 1. Repository and WIP state

### Before

| Item | Value |
|------|--------|
| Status lines | **38** |
| Modified | 9 paths (runtime URL WIP + `package.json` + desktop verify) |
| Untracked | Research docs, `lib/supabase-runtime-public-urls.test.mjs`, staging scripts |

### After

| Item | Value |
|------|--------|
| Status lines | **41** |
| New/modified in 8W.15 | `app/api/upload-video/route.ts`, `app/api/songs/[id]/route.ts`, `app/api/videos/repair-urls/route.ts`, `lib/supabase-runtime-public-urls.test.mjs` (untracked, edited) |
| `HEAD` / remote | **Unchanged** — `eccc4fa` |

**Preservation:** No `git add`, stash, reset, or clean. Pre-existing WIP hunks not rewritten.

---

## 2. Runtime URL resolution map

| Layer | Mechanism | Staging / Preview behavior |
|-------|-----------|------------------------------|
| **Constants** | `lib/supabase-config-constants.ts` — `SUPABASE_PROJECT_REF` / `SUPABASE_PROJECT_URL` | Production ref only; used as **locked production** identity, not as a silent runtime fallback when preview flags + resolver are active |
| **Core resolver** | `lib/supabase-config.ts` — `resolveServerSupabaseProjectSelection`, `resolveBrowserSupabaseProjectSelection`, `resolveActiveSupabaseProjectUrl`, `readSupabaseProjectUrl`, `resolveSupabaseLoginUrl`, `resolveSupabaseStorageUploadUrl` | Preview requires flags + staging ref lock + JWT ref match; mismatched anon/service keys **throw** |
| **Isolated E2E** | `lib/supabase-runtime-target.ts` — loopback only when dev flags set; blocked on Vercel/production | N/A on Preview |
| **Server clients** | `lib/server-supabase.ts` — `getSupabaseServerClient`, `getSupabaseLibraryClient` via `readSupabaseProjectUrl()` | **WIP:** library client aligned; committed `eccc4fa` library client used production constant |
| **Auth storage key** | `resolveSupabaseAuthStorageKey()` from selected ref | Per-environment isolation |
| **Browser auth URL** | `lib/supabase-auth-client.ts` — validates `*.supabase.co` | Rejects Vercel app host |
| **Song public URLs** | `lib/song-storage-path.ts` `buildSongPublicUrl` | **WIP:** uses `readSupabaseProjectUrl()`; **HEAD:** hardcoded `SUPABASE_PROJECT_URL` |
| **Desktop queue playback** | `lib/desktop-media-queue.ts` `resolveSongPlayableUrl` | **WIP:** uses resolver; **HEAD:** local helper preferred raw `NEXT_PUBLIC_SUPABASE_URL` else **production constant** (defect) |
| **Video public URL helpers** | `lib/supabase-storage-upload.ts` `buildVideoPublicStorageUrl` → `resolveSupabaseLoginUrl()` | Follows resolver |
| **Video catalog API** | `app/api/videos/route.ts` — `readSupabaseProjectUrl()` for public URL helper | OK at HEAD |
| **Audio proxy API** | `app/api/audio/route.ts` — `readSupabaseProjectUrl()` for fetch URL | OK at HEAD |
| **Upload lock** | `lib/upload-lock-server.ts` anon auth client | **WIP:** `readSupabaseProjectUrl()` |
| **Main video upload** | `app/api/video-upload/route.ts` | Uses `getSupabaseLibraryClient()` + `buildPersistedVideoUrlForUpload` |
| **Legacy form upload** | `app/api/upload-video/route.ts` | **Fixed 8W.15:** shared `getSupabaseServerClient()` |
| **Song delete** | `app/api/songs/[id]/route.ts` | **Fixed 8W.15:** shared server client |
| **Owner repair URLs** | `app/api/videos/repair-urls/route.ts` | **Fixed 8W.15:** `readSupabaseProjectUrl()` for rebuilt public URLs |
| **Upload audio** | `app/api/upload-audio/route.ts` | **WIP:** `buildSongPublicUrl` / `readSupabaseProjectUrl` |
| **Private bucket policy** | `lib/video-private-bucket-policy.ts` — ref from env URL when set | Staging + production refs in private-bucket list |

### Central resolver (source evidence)

Preview staging server path (`resolveServerSupabaseProjectSelection`) requires preview flags, staging ref `jzlegcbotqfzevtczwhx`, and matching legacy JWT refs on anon/service keys. Production tier rejects partial preview flags. Browser identity is **build-time** split via `NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY`.

**No Production contact** was used; isolation is proven with **synthetic JWTs** in unit tests.

---

## 3. Files inspected (representative)

- `lib/supabase-config.ts`, `supabase-config-constants.ts`, `supabase-runtime-target.ts`, `supabase-storage-upload.ts`, `supabase-auth-client.ts`
- `lib/server-supabase.ts`, `song-storage-path.ts`, `desktop-media-queue.ts`, `upload-lock-server.ts`, `canonical-video.ts`, `video-private-bucket-policy.ts`
- `app/api/upload-audio/route.ts`, `upload-video/route.ts`, `video-upload/route.ts`, `audio/route.ts`, `videos/route.ts`, `videos/repair-urls/route.ts`, `songs/[id]/route.ts`
- `lib/supabase-preview-staging.test.mjs`, `lib/supabase-runtime-public-urls.test.mjs`
- Grep sweep: `SUPABASE_PROJECT_URL`, `NEXT_PUBLIC_SUPABASE_URL` in `app/` and `lib/`

---

## 4. Confirmed defects and fixes

| Defect | Evidence | Fix (8W.15) | Overlap with WIP |
|--------|----------|-------------|------------------|
| `upload-video` duplicated `getSupabaseServerClient` using raw `process.env.NEXT_PUBLIC_SUPABASE_URL` — bypasses `readSupabaseProjectUrl()` JWT/ref validation | Source inspection; same antipattern as pre-WIP `server-supabase` | Import `getSupabaseServerClient` from `@/lib/server-supabase` | **None** (separate route from `video-upload`) |
| `songs/[id]` same duplicate client | Source inspection | Use shared `getSupabaseServerClient` | **None** |
| `videos/repair-urls` built public URLs from raw env | Source inspection; inconsistent with `videos/route.ts` | `readSupabaseProjectUrl()` | **None** |
| `buildSongPublicUrl` / desktop queue / library client on **committed** `eccc4fa` | HEAD vs WIP diff; failing isolation without WIP | **Already addressed in uncommitted WIP** — not re-hunked in 8W.15 | **Existing WIP** |

### Not fixed (documented risks)

| Location | Issue | Why deferred |
|----------|--------|--------------|
| `app/api/playlist-songs/route.ts`, `albums/*`, `artist-follows`, `song-likes`, `platform/storage-cleanup` | Local `getSupabaseServerClient` reading env only | Same pattern; narrow 8W.15 scope — batch in authorized commit |
| `app/page.tsx` debug fields | Display `process.env.NEXT_PUBLIC_SUPABASE_URL` | Debug UI only; not URL construction for storage |
| Committed `eccc4fa` without WIP | Production constant in `song-storage-path` / queue | Requires landing WIP commit |

---

## 5. Test coverage

| Suite | Role |
|-------|------|
| `lib/supabase-preview-staging.test.mjs` | Flags, tier, browser identity, storage upload origin, mismatch throws |
| `lib/supabase-runtime-public-urls.test.mjs` | Song/video public URLs, queue playable URL, storage upload URL, JWT mismatch; **static** guard that three API routes do not read `NEXT_PUBLIC_SUPABASE_URL` directly |
| `lib/video-private-bucket-policy.test.mjs` | Private bucket ref selection from configured URL |

### Results (exit codes)

| Command | Exit |
|---------|------|
| `npm run verify:supabase-runtime-urls` | **0** |
| `npx tsc --noEmit` | **0** |
| `npm run verify:desktop` | **0** |
| `node lib/supabase-preview-staging.test.mjs` | **0** |
| `node lib/video-private-bucket-policy.test.mjs` | **0** |

No new failures vs pre-8W.15 runs on this tree.

---

## 6. Environment isolation conclusion

With **preview flags + staging URL + matching synthetic staging JWTs**:

- `readSupabaseProjectUrl()`, `buildSongPublicUrl` (WIP), `buildVideoPublicStorageUrl`, `resolveSupabaseStorageUploadUrl`, and `resolveSongPlayableUrl` (WIP) resolve to **staging ref**; tests assert **no** `aehuszoadgqtbkxsliyy` host in those URLs.
- Mismatched staging URL + production anon/service keys **throw** (covered in runtime URL tests + preview-staging tests).
- **Gap until WIP lands on `main`:** committed `buildSongPublicUrl` and desktop queue still pin production without WIP; **do not deploy WIP-less preview** expecting full URL alignment.

---

## 7. Blockers

| Blocker | Notes |
|---------|--------|
| WIP not committed | Full alignment requires authorized commit of 8-file runtime WIP + tests |
| Duplicate server clients in other API routes | Listed above |
| Mac/iOS / Android native | Unchanged — BLOCKED on Linux |
| Live staging scripts | Untracked; need owner credentials |

---

## 8. Next recommended Linux task

1. **Authorized commit** bundling: runtime URL WIP, 8W.15 route fixes, `lib/supabase-runtime-public-urls.test.mjs`, `verify:supabase-runtime-urls`.
2. **Follow-up PR-sized change:** replace remaining duplicate `getSupabaseServerClient` implementations in album/playlist/artist routes with `@/lib/server-supabase`.
3. Run `npm run verify:supabase-runtime-urls && node lib/supabase-preview-staging.test.mjs` before any push.

---

## 9. Success statement

**Staging cannot accidentally resolve to the Production Supabase host** through the **audited resolver paths and tests**, provided preview configuration is valid and the **runtime URL WIP** is present for song/queue/library helpers. Additional API routes were tightened so legacy upload/delete/repair paths use the same resolver as the main server client. Remaining duplicate clients are **identified** but not yet migrated.