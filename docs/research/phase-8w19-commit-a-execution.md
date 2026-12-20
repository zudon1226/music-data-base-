# Phase 8W.19 — Commit A execution

**Executed (local):** 2026-12-14 ~20:42 −0500  
**Parent `HEAD` before commit:** `eccc4fae7bd0a10328a59f272a3d79e665f9172d`  
**New commit:** `5bee84ed56f3c9046e948325a63b6cd17653fe57` (short `5bee84e`)  
**Reference:** [phase-8w18-commit-a-final-preflight.md](./phase-8w18-commit-a-final-preflight.md)

**Not performed:** `git push`, deploy, migrations, Production data changes.

---

## 1. Pre-commit gates

| Check | Result |
|-------|--------|
| Branch | `main` |
| `HEAD` before staging | `eccc4fa` |
| `origin/main` (unchanged remote ref) | `eccc4fa` |
| Staging area before `git add` | **Empty** |
| Manifest paths staged | **14** (matches 8W.18 list) |
| Staged diff secret scan | No `sk_live` / `sk_test` / obvious service-role literals |
| `lib/founding-access.ts` | **Unstaged** ` M` |
| `lib/legal-acceptance-service.ts` | **Unstaged** ` M` |
| `lib/public-beta-*` diff vs parent | **0** lines |

### Pre-commit commands (all exit **0**)

- `npm run verify:supabase-runtime-urls`
- `node lib/supabase-preview-staging.test.mjs`
- `npx tsc --noEmit`
- `npm run verify:desktop`
- `node scripts/verify-pcc-backup-cleanup-auth.mjs`
- `node scripts/verify-queue-playlist-auth.mjs`

---

## 2. Commit details

**Subject:** `fix: align Supabase runtime URLs for preview staging`

**Body (as committed):**

```
Route song/video public URLs, desktop queue playback, upload-lock auth,
and duplicated API server clients through readSupabaseProjectUrl() so
preview staging cannot silently use the production Supabase host.

Adds verify:supabase-runtime-urls with synthetic JWT coverage.
```

**Note:** Commit object includes hook-added `Co-authored-by: Grok Build <cursoragent@cursor.com>` trailer.

**Stats:** 14 files changed, 234 insertions(+), 99 deletions(−).

### Files in commit (exact)

1. `app/api/platform/storage-cleanup/route.ts`
2. `app/api/playlist-songs/route.ts`
3. `app/api/songs/[id]/route.ts`
4. `app/api/upload-audio/route.ts`
5. `app/api/upload-video/route.ts`
6. `app/api/video-upload/route.ts`
7. `app/api/videos/repair-urls/route.ts`
8. `lib/desktop-media-queue.ts`
9. `lib/server-supabase.ts`
10. `lib/song-storage-path.ts`
11. `lib/supabase-runtime-public-urls.test.mjs` (**new**)
12. `lib/upload-lock-server.ts`
13. `package.json`
14. `scripts/verify-desktop-regression-lock.mjs`

---

## 3. Post-commit state

| Item | Value |
|------|--------|
| Local `HEAD` | `5bee84e` |
| `origin/main` | Still `eccc4fa` (**not pushed**) |
| Ahead of origin | **1** commit |

### Remaining working tree (preserved WIP)

**Modified (unstaged), as intended:**

- `lib/founding-access.ts`
- `lib/legal-acceptance-service.ts`

**Untracked:** Research docs (8W.14–8W.18, etc.), `docs/audits/`, staging verify scripts — unchanged policy.

### Post-commit verification (exit **0**)

- `npm run verify:supabase-runtime-urls`
- `node lib/supabase-preview-staging.test.mjs`
- `npx tsc --noEmit`
- `npm run verify:desktop`

---

## 4. Result

| Verdict | **PASS** |
|---------|----------|

Commit A executed per 8W.18 manifest. Excluded founding/legal WIP and all unrelated untracked files remain outside the commit.

---

## 5. Next authorized step (not done here)

- Owner: **`git push origin main`** when authorized, then Production-first deploy verification for `5bee84e`.
- Optional Commit B: document-only `docs/research/phase-8w14`–`8w19` when authorized.
- Commit C: founding + legal WIP when authorized.