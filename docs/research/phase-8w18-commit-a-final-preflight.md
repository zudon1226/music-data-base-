# Phase 8W.18 — Commit A final preflight

**Audit time (UTC):** 2026-12-15  
**Repository:** `<repo>`  
**Authorization:** No `git add`, commit, push, deploy, or Production mutation performed in this phase

---

## 1. Repository protection

| Check | Result |
|-------|--------|
| Branch | `main` |
| `HEAD` | `eccc4fae7bd0a10328a59f272a3d79e665f9172d` |
| `origin/main` | `eccc4fae7bd0a10328a59f272a3d79e665f9172d` |
| Staged changes | **None** (`git diff --cached` empty) |
| `git status --short` lines | **46** (15 modified + 31 untracked; +1 vs 8W.17 from untracked `phase-8w17` doc) |

**WIP preserved:** No stash, reset, clean, or restore. All modified and untracked files remain.

---

## 2. Commit A manifest verification (14 paths)

Source: [phase-8w17-supabase-release-boundary-audit.md](./phase-8w17-supabase-release-boundary-audit.md).

| # | Path | Working tree | Expected change present? |
|---|------|--------------|---------------------------|
| 1 | `lib/server-supabase.ts` | ` M` | **Yes** — library client uses `readSupabaseProjectUrl()` |
| 2 | `lib/song-storage-path.ts` | ` M` | **Yes** — `buildSongPublicUrl` via resolver |
| 3 | `lib/desktop-media-queue.ts` | ` M` | **Yes** — resolver; no raw env/production fallback |
| 4 | `lib/upload-lock-server.ts` | ` M` | **Yes** — auth client URL via resolver |
| 5 | `app/api/upload-audio/route.ts` | ` M` | **Yes** — public song URLs aligned |
| 6 | `app/api/upload-video/route.ts` | ` M` | **Yes** — shared `getSupabaseServerClient` |
| 7 | `app/api/video-upload/route.ts` | ` M` | **Yes** — unused production constant import removed |
| 8 | `app/api/videos/repair-urls/route.ts` | ` M` | **Yes** — `readSupabaseProjectUrl()` for repair URLs |
| 9 | `app/api/songs/[id]/route.ts` | ` M` | **Yes** — shared server client |
| 10 | `app/api/playlist-songs/route.ts` | ` M` | **Yes** — shared server client; no raw env URL |
| 11 | `app/api/platform/storage-cleanup/route.ts` | ` M` | **Yes** — shared server client; no raw env URL |
| 12 | `lib/supabase-runtime-public-urls.test.mjs` | `??` | **Yes** — untracked; jiti + static route audit |
| 13 | `package.json` | ` M` | **Yes** — `verify:supabase-runtime-urls` script |
| 14 | `scripts/verify-desktop-regression-lock.mjs` | ` M` | **Yes** — `resolveActiveSupabaseProjectUrl` assertion |

**Dependencies:** `lib/test-ts-jiti.mjs` — **present** on `HEAD` (not in manifest; committed dependency).

**Manifest expansion:** **None.**

### Exclusions confirmed

| Path | Status |
|------|--------|
| `lib/founding-access.ts` | ` M` — **not** in Commit A |
| `lib/legal-acceptance-service.ts` | ` M` — **not** in Commit A |
| `lib/public-beta-*` checkout helpers | **0** diff lines vs `HEAD` |

---

## 3. Final validation (8W.17 pre-commit block)

| Command | Exit |
|---------|------|
| `npm run verify:supabase-runtime-urls` | **0** |
| `node lib/supabase-preview-staging.test.mjs` | **0** |
| `npx tsc --noEmit` | **0** |
| `npm run verify:desktop` | **0** |
| `node scripts/verify-pcc-backup-cleanup-auth.mjs` | **0** |
| `node scripts/verify-queue-playlist-auth.mjs` | **0** |

### Additional (upload / storage context)

| Command | Exit | Notes |
|---------|------|--------|
| `node lib/video-private-bucket-policy.test.mjs` | **0** | Storage/ref policy |
| `node scripts/verify-library-album-save.mjs` | **1** | **Baseline** — `LIBRARY_ALBUM_SAVE_FAILS=2`; unrelated to Commit A |

**Commit A gate suite:** **all 0** (six commands in pre-commit block).

---

## 4. Owner authorization — exact git instructions (do not run until authorized)

### Pre-commit status check (run from repo root)

```bash
cd <repo>
git rev-parse HEAD origin/main   # expect eccc4fa both
git diff --cached --stat         # expect empty
git status --short lib/founding-access.ts lib/legal-acceptance-service.ts  # expect leading " M"
```

Re-run the six-command validation block from §3.

### Exact `git add` paths (14 only — no globs, no `-A`)

```bash
git add lib/server-supabase.ts
git add lib/song-storage-path.ts
git add lib/desktop-media-queue.ts
git add lib/upload-lock-server.ts
git add app/api/upload-audio/route.ts
git add app/api/upload-video/route.ts
git add app/api/video-upload/route.ts
git add app/api/videos/repair-urls/route.ts
git add 'app/api/songs/[id]/route.ts'
git add app/api/playlist-songs/route.ts
git add app/api/platform/storage-cleanup/route.ts
git add lib/supabase-runtime-public-urls.test.mjs
git add package.json
git add scripts/verify-desktop-regression-lock.mjs
```

**Post-`git add` check:**

```bash
git diff --cached --stat
# Expect exactly 14 files; must NOT list founding-access, legal-acceptance, or other WIP
git diff --cached --name-only | wc -l   # expect 14
```

### Proposed commit message

```
fix: align Supabase runtime URLs for preview staging

Route song/video public URLs, desktop queue playback, upload-lock auth,
and duplicated API server clients through readSupabaseProjectUrl() so
preview staging cannot silently use the production Supabase host.

Adds verify:supabase-runtime-urls with synthetic JWT coverage.
```

### Post-commit verification (after owner runs `git commit` — not in this phase)

```bash
git show --stat HEAD
git status --short   # founding/legal WIP should remain unstaged modified
npm run verify:supabase-runtime-urls
node lib/supabase-preview-staging.test.mjs
npx tsc --noEmit
npm run verify:desktop
```

Push and Production deploy remain **separate** authorization.

---

## 5. Restrictions honored

No staging, commit, push, deployment, migrations, Production data access, paid enablement, or native Mac/iOS/Android work.

---

## 6. Conclusion

| Verdict | **PASS** |
|---------|----------|

The **exact 14-path Commit A manifest** matches [8W.17](./phase-8w17-supabase-release-boundary-audit.md), all required changes are present, exclusions remain unstaged, beta locks are untouched, and the **8W.17 pre-commit validation block exits 0**.

**Ready for owner authorization** to run the explicit `git add` list and `git commit` only. Push/deploy is a **later** step.

**Note:** `verify-library-album-save` remains a **baseline failure** (exit 1) and is **not** a Commit A gate.