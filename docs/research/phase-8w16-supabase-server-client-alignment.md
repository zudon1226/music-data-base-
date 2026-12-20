# Phase 8W.16 — Supabase server client alignment

**Date (UTC):** 2026-12-15  
**Host:** Linux Mint 22.3 — Mac/iOS/Android native **not performed**  
**Baseline:** `eccc4fae7bd0a10328a59f272a3d79e665f9172d` (`main` = `origin/main`)  
**Authorization:** No stage, commit, push, deploy, Production DB, or paid enablement

---

## 1. Repository and WIP preservation

### Before

| Item | Value |
|------|--------|
| Status lines | **42** (includes prior 8W.14–8W.15 WIP and untracked research/tests) |

### After

| Item | Value |
|------|--------|
| Status lines | **44** (+2 modified API routes; test file still untracked) |
| `HEAD` | **Unchanged** — `eccc4fa` |

No `git add`, stash, reset, clean, or overwrite of unrelated modified files (`lib/server-supabase.ts` WIP touched only indirectly via imports — **no new edits** to that file in 8W.16).

---

## 2. Audit results (requested routes)

| Route | Prior pattern | Resolver coverage after 8W.16 |
|-------|---------------|-------------------------------|
| `app/api/playlist-songs/route.ts` | Local `createClient` + `process.env.NEXT_PUBLIC_SUPABASE_URL` + service role | **`getSupabaseServerClient()`** → `readSupabaseProjectUrl()` + `readSupabaseServiceRoleKey()` |
| `app/api/platform/storage-cleanup/route.ts` | Same env-only duplicate | **`getSupabaseServerClient()`** (platform owner auth unchanged) |
| `app/api/albums/route.ts` | Wrapper → `getSupabaseLibraryClient()` | **Already aligned** — library URL via WIP `readSupabaseProjectUrl()` |
| `app/api/albums/create/route.ts` | `getSupabaseLibraryClient()` | **Already aligned** |
| `app/api/albums/items/route.ts` | `getSupabaseLibraryClient()` | **Already aligned** |
| `app/api/song-likes/route.ts` | Wrapper → `getSupabaseLibraryClient()` | **Already aligned** (library key = service role or anon fallback; not switched to service-only client) |
| `app/api/artist-follows/route.ts` | Wrapper → `getSupabaseLibraryClient()` | **Already aligned** |

### Service-role vs library client (preserved)

- **Playlist songs** and **storage cleanup** require **service role** behavior (same as former duplicates) → `getSupabaseServerClient()`.
- **Albums / likes / follows** intentionally use **`getSupabaseLibraryClient()`** (service role when configured, anon fallback for library reads) — **not** migrated to service-only client to avoid RLS/auth behavior change.

### Shared WIP overlap

`lib/server-supabase.ts` is modified in existing WIP (`getSupabaseLibraryClient` uses `readSupabaseProjectUrl()`). 8W.16 **only imports** that module; **no additional hunks** on the WIP file.

---

## 3. Implementation changes (8W.16 only)

| File | Change |
|------|--------|
| `app/api/playlist-songs/route.ts` | Remove duplicate client; import `getSupabaseServerClient` |
| `app/api/platform/storage-cleanup/route.ts` | Same |
| `lib/supabase-runtime-public-urls.test.mjs` (untracked) | Extend static audit:上述 routes + library-client routes |

---

## 4. Verification

### Synthetic runtime tests (unchanged behavior)

- Production / staging resolution, JWT mismatch throws, song/video/queue URLs — via existing cases in `verify:supabase-runtime-urls`.

### New static guards

- No `process.env.NEXT_PUBLIC_SUPABASE_URL` in audited service routes.
- Service routes import `@/lib/server-supabase` and omit `@supabase/supabase-js` direct `createClient`.
- Library routes use `getSupabaseLibraryClient` without direct env URL reads.

### Exit codes

| Command | Exit | Notes |
|---------|------|--------|
| `npm run verify:supabase-runtime-urls` | **0** | Includes new static checks |
| `npx tsc --noEmit` | **0** | |
| `npm run verify:desktop` | **0** | |
| `node lib/supabase-preview-staging.test.mjs` | **0** | |
| `node scripts/verify-pcc-backup-cleanup-auth.mjs` | **0** | Static wiring + optional live skipped |
| `node scripts/verify-queue-playlist-auth.mjs` | **0** | |
| `node scripts/verify-library-album-save.mjs` | **0** | **Pre-existing:** `LIBRARY_ALBUM_SAVE_FAILS=2` (Save Album UI markers) — **not introduced by 8W.16** |

---

## 5. Remaining exceptions

| Location | Reason |
|----------|--------|
| `app/api/launch/status/route.ts` | Diagnostic `hasSupabaseUrl` boolean only — not client construction |
| `app/page.tsx` | Debug display fields — not audited storage URL builders |
| Committed `eccc4fa` without full WIP | `song-storage-path`, `desktop-media-queue` still need WIP commit for complete URL alignment |
| Local wrappers `getSupabaseServerClient() { return getSupabaseLibraryClient(); }` on albums/likes/follows | Cosmetic duplicate names; behavior already uses shared factory |

No remaining **audited** API route in the 8W.16 list constructs Supabase clients from raw `NEXT_PUBLIC_SUPABASE_URL`.

---

## 6. Environment isolation statement

With preview flags, staging URL, and matching synthetic JWTs, **service and library clients** in the audited routes obtain the project host through **`readSupabaseProjectUrl()`** (and library key helpers). Mismatched staging URL + production keys **throw** in the resolver (covered by runtime + preview-staging tests). No production fallback was added for missing staging configuration.

---

## 7. Next safe Linux-compatible task

1. **Authorized commit** grouping: runtime URL WIP (`lib/server-supabase`, storage paths, upload routes), 8W.15–8W.16 API alignments, `lib/supabase-runtime-public-urls.test.mjs`, `verify:supabase-runtime-urls` in `package.json`.
2. Pre-commit: `npm run verify:supabase-runtime-urls && node lib/supabase-preview-staging.test.mjs && npx tsc --noEmit`.
3. Optional: rename album/like/follow wrappers to call `getSupabaseLibraryClient()` directly (style-only).
4. Investigate `verify-library-album-save` failures separately (UI regression, unrelated to Supabase URL).