# Phase 8W.17 — Supabase runtime alignment release boundary audit

**Audit time (UTC):** 2026-12-15  
**Repository:** `<repo>`  
**Branch:** `main`  
**`HEAD` / `origin/main`:** `eccc4fae7bd0a10328a59f272a3d79e665f9172d`  
**Authorization:** No stage, commit, push, deploy, or Production mutation

---

## 1. Repository state

**`git status --short` line count:** **45** (15 modified + 30 untracked).

### Modified (15)

| Path |
|------|
| `app/api/platform/storage-cleanup/route.ts` |
| `app/api/playlist-songs/route.ts` |
| `app/api/songs/[id]/route.ts` |
| `app/api/upload-audio/route.ts` |
| `app/api/upload-video/route.ts` |
| `app/api/video-upload/route.ts` |
| `app/api/videos/repair-urls/route.ts` |
| `lib/desktop-media-queue.ts` |
| `lib/founding-access.ts` |
| `lib/legal-acceptance-service.ts` |
| `lib/server-supabase.ts` |
| `lib/song-storage-path.ts` |
| `lib/upload-lock-server.ts` |
| `package.json` |
| `scripts/verify-desktop-regression-lock.mjs` |

### Untracked (subset relevant to release)

| Path |
|------|
| `lib/supabase-runtime-public-urls.test.mjs` |
| `docs/research/phase-8w14-linux-development-continuation.md` |
| `docs/research/phase-8w15-supabase-runtime-url-alignment.md` |
| `docs/research/phase-8w16-supabase-server-client-alignment.md` |
| `docs/research/phase-8w17-supabase-release-boundary-audit.md` (this file) |

All other untracked entries (staging scripts, broader research, `docs/audits/`) — **out of scope** for this release.

**Diff stat vs `HEAD`:** 15 files, **+31 / −101** lines. **`lib/supabase-config.ts` is not modified** (resolver already on `eccc4fa`).

---

## 2. Per-file release classification

| Path | Status | Relevant change | Required for runtime URL release? | Unrelated WIP overlap? | Same release safe? |
|------|--------|-----------------|----------------------------------|-------------------------|-------------------|
| `lib/server-supabase.ts` | M | `getSupabaseLibraryClient()` uses `readSupabaseProjectUrl()` | **Yes** | No | **Yes** |
| `lib/song-storage-path.ts` | M | `buildSongPublicUrl` via resolver | **Yes** | No | **Yes** |
| `lib/desktop-media-queue.ts` | M | Queue playable URLs via resolver (no env/prod fallback) | **Yes** | No | **Yes** |
| `lib/upload-lock-server.ts` | M | Upload-lock anon client uses `readSupabaseProjectUrl()` | **Yes** | No | **Yes** |
| `app/api/upload-audio/route.ts` | M | Public song URL via `buildSongPublicUrl` / resolver | **Yes** | No | **Yes** |
| `app/api/upload-video/route.ts` | M | Shared `getSupabaseServerClient` | **Yes** | No | **Yes** |
| `app/api/video-upload/route.ts` | M | Remove unused `SUPABASE_PROJECT_URL` import | **Yes** (hygiene) | No | **Yes** |
| `app/api/videos/repair-urls/route.ts` | M | Video public URL via `readSupabaseProjectUrl()` | **Yes** | No | **Yes** |
| `app/api/songs/[id]/route.ts` | M | Shared server client | **Yes** | No | **Yes** |
| `app/api/playlist-songs/route.ts` | M | Shared server client | **Yes** | No | **Yes** |
| `app/api/platform/storage-cleanup/route.ts` | M | Shared server client | **Yes** | No | **Yes** |
| `lib/supabase-runtime-public-urls.test.mjs` | ?? | Jiti tests + static route audit | **Yes** | No | **Yes** |
| `package.json` | M | `verify:supabase-runtime-urls` script | **Yes** | No | **Yes** |
| `scripts/verify-desktop-regression-lock.mjs` | M | Expect `resolveActiveSupabaseProjectUrl` in config | **Yes** | No | **Yes** |
| `docs/research/phase-8w14*.md` … `8w16*.md` | ?? | Audit trail | Optional | No | **Yes** (docs-only commit or with tests) |
| `lib/founding-access.ts` | M | `approvedFoundingMemberGrantsCreatorUpload` | **No** | **Yes** — founding/upload policy | **No** — separate commit |
| `lib/legal-acceptance-service.ts` | M | Shared creator-upload block message constant | **No** | **Yes** — legal copy | **No** — separate commit |

**Albums / song-likes / artist-follows:** No diff vs `HEAD`; already use `getSupabaseLibraryClient()` — covered once `server-supabase.ts` ships.

---

## 3. Dependency and regression review

| Check | Result |
|-------|--------|
| Test loader | `lib/supabase-runtime-public-urls.test.mjs` uses committed `lib/test-ts-jiti.mjs` + `jiti` — **OK** |
| Partial migration | All modified API routes in diff use shared factories or resolver; no remaining env-only clients in release set | **OK** |
| Staging → Production silent fallback | Removed in `desktop-media-queue`; resolver throws on JWT mismatch — **OK** |
| RLS / auth | Service routes → `getSupabaseServerClient()` (service role); library routes unchanged (`getSupabaseLibraryClient`) | **OK** |
| Paid locks | `git diff HEAD` on `lib/public-beta-*` — **empty** | **OK** |
| Production config / Capacitor | Not in diff | **OK** |
| `upload-lock-server` + `founding-access` | Upload lock file is release-safe; **founding-access WIP must not** ship in same commit if avoiding policy change | **Split commits** |

### Save Album UI markers (out of scope)

**Script:** `scripts/verify-library-album-save.mjs`  
**Failures (2):** expects literal `Save Album` / `title={isAlbumSaved ? "Saved" : "Save Album"}` in `app/page.tsx`.

**Source:** Recent-playlist UI now uses **“Add to Library” / “Remove from Library”** (e.g. ~`app/page.tsx` 23693–23694). Verify strings are **stale** relative to product copy — **not caused** by Supabase URL diffs (no `page.tsx` in release set).

**Conclusion:** **Baseline verifier drift**; fix verifier or UI in a **separate** task.

### Other baseline failures (non-blocking for URL release)

| Script | Exit | Issue |
|--------|------|--------|
| `verify-library-album-save.mjs` | **1** | 2 fails above |
| `verify-global-player-clearance.mjs` / `npm run verify:playback` | **1** | `FAIL mobile player clears right edge (not right:0)` — layout/CSS static check, unrelated to Supabase |

---

## 4. Validation results (actual)

| Command | Exit | Notes |
|---------|------|--------|
| `npm run verify:supabase-runtime-urls` | **0** | |
| `npx tsc --noEmit` | **0** | |
| `npm run verify:desktop` | **0** | |
| `node lib/supabase-preview-staging.test.mjs` | **0** | No `verify:supabase-preview-staging` npm alias |
| `node scripts/verify-pcc-backup-cleanup-auth.mjs` | **0** | Live probes skipped without `VERIFY_BASE_URL` |
| `node scripts/verify-queue-playlist-auth.mjs` | **0** | |
| `node lib/video-private-bucket-policy.test.mjs` | **0** | |
| `npm run verify:media-download` | **0** | |
| `node scripts/verify-library-album-save.mjs` | **1** | `LIBRARY_ALBUM_SAVE_FAILS=2` — baseline |
| `npm run verify:playback` | **1** | `GLOBAL_PLAYER_CLEARANCE_FAILS=1` — baseline |

**Release-focused suite (URL alignment):** **PASS** (all **0**).

**Broader suite:** **not clean** — unrelated static UI verifiers exit **1**.

---

## 5. Release manifest (exact)

### Required — runtime alignment (12 code paths + 2 tooling)

```
lib/server-supabase.ts
lib/song-storage-path.ts
lib/desktop-media-queue.ts
lib/upload-lock-server.ts
app/api/upload-audio/route.ts
app/api/upload-video/route.ts
app/api/video-upload/route.ts
app/api/videos/repair-urls/route.ts
app/api/songs/[id]/route.ts
app/api/playlist-songs/route.ts
app/api/platform/storage-cleanup/route.ts
lib/supabase-runtime-public-urls.test.mjs
package.json
scripts/verify-desktop-regression-lock.mjs
```

### Optional — documentation

```
docs/research/phase-8w14-linux-development-continuation.md
docs/research/phase-8w15-supabase-runtime-url-alignment.md
docs/research/phase-8w16-supabase-server-client-alignment.md
docs/research/phase-8w17-supabase-release-boundary-audit.md
```

### Excluded — unrelated modified WIP

```
lib/founding-access.ts
lib/legal-acceptance-service.ts
```

### Excluded — untracked (not part of 8W.14–8W.16 URL work)

```
scripts/compare-staging-direct-auth.mjs
scripts/verify-auth-login-submit.mjs
scripts/verify-staging-browser-login.mjs
scripts/verify-staging-firefox-login.mjs
scripts/verify-staging-runtime-selection.mjs
docs/audits/
(other phase research docs pre-dating 8W.14)
```

### Shared files — special handling

None require interactive `git add -p` across unrelated hunks if **founding** and **legal** are **omitted** from the commit. Each release file has **only** URL-alignment hunks in the current diff.

---

## 6. Proposed commit grouping (do not execute)

### Commit A — `fix: align Supabase runtime URLs for preview staging` (recommended single commit)

**Stage only** the 14 paths in “Required” above (use explicit `git add <path>` per file).

**Pre-commit commands:**

```bash
npm run verify:supabase-runtime-urls
node lib/supabase-preview-staging.test.mjs
npx tsc --noEmit
npm run verify:desktop
node scripts/verify-pcc-backup-cleanup-auth.mjs
node scripts/verify-queue-playlist-auth.mjs
```

### Commit B — `docs: Supabase runtime alignment audit (8W.14–8W.17)` (optional)

Four research markdown files only.

### Commit C — separate authorization (not URL release)

- `lib/founding-access.ts`
- `lib/legal-acceptance-service.ts`

---

## 7. Release readiness

| Verdict | **CONDITIONAL** |
|---------|-------------------|

**Rationale:**

- **Ready:** Focused URL alignment set is **internally consistent**, **fully tested** by `verify:supabase-runtime-urls` + preview-staging + tsc + desktop + related auth scripts (**all exit 0**).
- **Conditions:** (1) **Exclude** founding/legal WIP from Commit A. (2) Treat library-album-save and global-player verifier failures as **pre-existing**, not release gates unless owner expands scope. (3) **Authorized** `git add` per path + commit + separate deploy authorization before Production.

**Not BLOCKED** on Mac/iOS or Android.

---

## 8. Remaining blockers

| Blocker | Owner action |
|---------|----------------|
| WIP split | Stage only manifest paths; never `git add .` |
| Remote | Commit + push require explicit authorization |
| Production deploy | Separate production-first verification after push |
| Stale verifiers | Update `verify-library-album-save.mjs` or accept baseline fail until UI/copy alignment task |

---

## 9. Next recommended action

1. Owner approves **Commit A** file list.
2. Run pre-commit command block above on Linux (Node 20+ OK for these scripts; Capacitor CLI not required).
3. Explicit `git add` each of the 14 required paths → commit → **separate** push/deploy approval.
4. Leave `founding-access` / `legal-acceptance` for a dedicated founding/legal commit.