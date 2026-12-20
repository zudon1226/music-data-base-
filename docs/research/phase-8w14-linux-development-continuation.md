# Phase 8W.14 — Linux-safe MDB development continuation

**Last updated (UTC):** 2026-12-15  
**Host:** Linux Mint 22.3 (`x86_64`; hostname `Icon-MacBookPro` is **not** macOS)  
**Authorization:** No commit, push, deploy, migrations, Production mutations, or paid enablement

This document covers **two** Linux continuation passes on the same phase: (A) test harness + npm verify wiring, (B) video URL test coverage + dead import cleanup.

---

## Mac / iOS exclusion

| Item | Status |
|------|--------|
| Physical MacBook | **Unavailable** |
| `npx cap sync ios`, Xcode, SPM, signing, Face ID QA | **BLOCKED** |

See [phase-8w12-macos-ios-readiness.md](./phase-8w12-macos-ios-readiness.md).

---

## Phase 8W.13 status

**No** `phase-8w13` research artifact in the repository.

---

## Git state

### Pass A — before (start of 8W.14)

| Field | Value |
|-------|--------|
| Path | `<repo>` |
| Branch | `main` |
| `HEAD` / `origin/main` | `eccc4fae7bd0a10328a59f272a3d79e665f9172d` |
| Status lines | **35** |

### Pass B — before (this continuation prompt)

| Field | Value |
|-------|--------|
| `HEAD` / `origin/main` | **Unchanged** — `eccc4fa` |
| Status lines | **37** (after Pass A: +`package.json`, +`phase-8w14` doc untracked) |

### After Pass B

| Field | Value |
|-------|--------|
| `HEAD` / `origin/main` | **Unchanged** — `eccc4fa` |
| Status lines | **38** (+`app/api/video-upload/route.ts`) |
| Commits / push | **None** |

### WIP preservation

No `git add`, `git add -A`, `stash`, `reset`, or `clean`.

**Modified paths (9):**

| File | Origin |
|------|--------|
| `app/api/upload-audio/route.ts` | Pre-existing WIP |
| `app/api/video-upload/route.ts` | **Pass B** — remove unused `SUPABASE_PROJECT_URL` import |
| `lib/desktop-media-queue.ts` | Pre-existing WIP |
| `lib/founding-access.ts` | Pre-existing WIP |
| `lib/legal-acceptance-service.ts` | Pre-existing WIP |
| `lib/server-supabase.ts` | Pre-existing WIP |
| `lib/song-storage-path.ts` | Pre-existing WIP |
| `lib/upload-lock-server.ts` | Pre-existing WIP |
| `package.json` | **Pass A** — `verify:supabase-runtime-urls` |
| `scripts/verify-desktop-regression-lock.mjs` | Pre-existing WIP |

**Untracked (unchanged policy):** `lib/supabase-runtime-public-urls.test.mjs` (edited Pass A + B), research docs, staging scripts, `docs/audits/`.

---

## Android on Linux

| Tool | Status |
|------|--------|
| Node 22 (`nvm use 22`) | **Available** — v22.23.5 |
| JDK / Android SDK | **BLOCKED** — `java` absent; `ANDROID_HOME` unset |
| `npx cap sync android` | **Not attempted** |

---

## Workstream

**Supabase runtime project URL alignment** for Preview/staging isolation (playback, song URLs, video public URL helpers, upload-lock / library clients).

**Why highest priority on Linux:** Documented security boundary (Preview must not emit production Supabase hosts); cohesive in-tree WIP; synthetic JWT tests need no credentials; complements [phase-8w10](./phase-8w10-production-domain-verification.md) Production acceptance without touching Mac/iOS.

---

## Implementation changes

### Pass A

1. **`lib/supabase-runtime-public-urls.test.mjs`** — `createTsJiti()` loader (matches `supabase-preview-staging.test.mjs`); run via `node`.
2. **`package.json`** — `"verify:supabase-runtime-urls": "node lib/supabase-runtime-public-urls.test.mjs"`.

### Pass B

3. **`lib/supabase-runtime-public-urls.test.mjs`** — Assert `buildVideoPublicStorageUrl()` uses **production** ref by default and **staging** ref under preview env (no production host in staging URLs).
4. **`app/api/video-upload/route.ts`** — Remove **unused** `SUPABASE_PROJECT_URL` import; route already uses `getSupabaseLibraryClient()` (WIP: `readSupabaseProjectUrl()`) and `buildPersistedVideoUrlForUpload()` → `resolveSupabaseLoginUrl()` / `resolveSupabaseStorageUploadUrl()`.

### Pre-existing WIP (not rewritten in 8W.14; summary)

Runtime URL selection in `song-storage-path`, `desktop-media-queue`, `server-supabase`, `upload-lock-server`, `upload-audio`; founding upload grant; shared legal block message; desktop verify string for `resolveActiveSupabaseProjectUrl`.

---

## Tests and validation (exit codes)

| Command | Exit | When |
|---------|------|------|
| `npm run verify:supabase-runtime-urls` | **0** | Pass A + Pass B |
| `node lib/supabase-preview-staging.test.mjs` | **0** | Pass A |
| `npm run verify:desktop` | **0** | Pass A + Pass B |
| `npm run verify:biometric-session` | **0** | Pass A |
| `npx tsc --noEmit` | **0** | Pass A + Pass B |

No new failures observed in these runs.

---

## Risks / blockers

| Item | Notes |
|------|--------|
| WIP not on remote `main` | Preview URL safety awaits **authorized commit** |
| Staging live scripts (`verify-staging-*.mjs`) | Untracked; need credentials / owner auth to run against Preview |
| Mac/iOS biometric | **BLOCKED** until physical Mac + `cap sync ios` authorization |
| Android native | **BLOCKED** on this host (no JDK/SDK) |
| Paid flows | Untouched; billing verify suite not run |

---

## Recommended next safe task

1. **Owner review** of the nine-file modified set + `lib/supabase-runtime-public-urls.test.mjs`.
2. **Authorized commit** bundling runtime-URL WIP, test, and `verify:supabase-runtime-urls` (separate prompt).
3. **Linux:** `npm run verify:supabase-runtime-urls && node lib/supabase-preview-staging.test.mjs` before commit.
4. Optional: run untracked `verify-staging-runtime-selection.mjs` on Preview **only with owner credentials**.
5. **Mac (when available):** iOS sync per 8W.12 — not on Linux.

---

## Success criteria

- Linux **validated** progress (tests + npm verify + video URL assertions + import hygiene).
- All prior WIP **preserved**; no destructive git ops.
- Mac/iOS **untouched**.