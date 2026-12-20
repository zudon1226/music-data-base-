# Phase 8W.1 — Two-file hotfix validation and commit preparation

**Date:** 2026-12-14  
**Base SHA:** `12f8ed419b814b5c080bda70c5712229ee78f08d`  
**Checkout:** `music-data-base-/` on `main` (unchanged `HEAD`)  
**Status:** Two files **verified** for content/secrets; **necessary** for P0 modules; **not sufficient** for full `npm run build` at `12f8ed4` without additional commits.

---

## 1. Git state

| Check | Result |
|-------|--------|
| Branch | `main` |
| `HEAD` | `12f8ed419b814b5c080bda70c5712229ee78f08d` |
| Hotfix files staged/committed | **No** |
| Main checkout WIP | **Unchanged** (same modified/untracked set as Phase 8T) |

---

## 2. File inspection and provenance

### `lib/supabase-config-constants.ts` (3 lines)

| Item | Finding |
|------|---------|
| Purpose | Single source for locked Production ref `aehuszoadgqtbkxsliyy` + URL |
| Secrets | **None** — public project ref only |
| Provenance | **Byte-identical** to parent clone `music-data-base-clone/lib/supabase-config-constants.ts` |
| Git | **Untracked** (`??`) in main checkout |

### `lib/auth-preview-staging-notice.ts` (62 lines)

| Item | Finding |
|------|---------|
| Purpose | Preview-staging auth UX copy + `isPreviewStagingBrowserAuth()` |
| Secrets | **None** — user-facing strings; mentions staging ref constant from `supabase-config` |
| Provenance | **Byte-identical** to parent clone `lib/auth-preview-staging-notice.ts` |
| Git | **Untracked** (`??`) |
| Dependency | Requires **`PREVIEW_STAGING_SUPABASE_PROJECT_REF`** and **`resolveBrowserSupabaseProjectSelection`** exported from `./supabase-config` |

**Important:** At `12f8ed4`, committed `lib/supabase-config.ts` is the **legacy** variant (~309 lines) and does **not** export preview-staging symbols. Local **modified** (uncommitted) `lib/supabase-config.ts` imports `supabase-config-constants` and defines full preview-staging resolution. The two-file hotfix **does not** replace that gap.

---

## 3. Import / usage map (at `12f8ed4` + hotfix files)

### `supabase-config-constants.ts`

| Importer | In `12f8ed4` tree? |
|----------|-------------------|
| `lib/video-private-bucket-policy.ts` | **Yes** (committed) |
| `lib/video-playback-staging-server.ts` | **Yes** (committed) |
| `lib/supabase-config.ts` | **No** — only on disk WIP (` M lib/supabase-config.ts`) |

### `auth-preview-staging-notice.ts`

| Importer | Symbols used |
|----------|----------------|
| `app/page.tsx` | `isPreviewStagingBrowserAuth`, `previewStagingLoginHintForAuthError` |

**Other exports** in notice file (`previewStagingForgotPasswordSubtitle`, etc.) are not imported by committed `page.tsx`; safe to ship as a unit.

### Committed RC modules that still expect preview exports from `supabase-config` (without constants-only fix)

`lib/video-private-bucket-policy.ts`, `lib/video-playback-staging-server.ts`, `lib/video-signed-playback-client.ts` import `PREVIEW_STAGING_*` / `resolve*SupabaseProjectSelection` from **`./supabase-config`**, not present at `12f8ed4`.

---

## 4. Secret scan (both files)

| Pattern | Result |
|---------|--------|
| JWT / `eyJ` | **0** |
| `sk_live` / `sk_test` | **0** |
| Env literals / API keys | **0** |
| Password-related text | User-facing copy only in auth-notice (not credentials) |

---

## 5. Focused tests (main checkout — full WIP on disk)

| Suite | Result |
|-------|--------|
| Migration static | **PASS** |
| Upload path guard + idempotency | **PASS** |
| Video policy / playback / gate unit tests | **PASS** |

### TypeScript (main checkout, untracked modules present)

| Metric | Value |
|--------|------:|
| Total `error TS` lines | **4** |
| All in `app/page.tsx` | **4** (known keyboard listener debt) |
| `npx tsc --noEmit` exit | **1** |

---

## 6. Isolated build (`12f8ed4` worktree)

**Setup:** `git worktree` at `12f8ed4`, `npm ci`, copy **only** the two verified files into `lib/`, env from **`.env.staging.local`** (staging ref only) + Preview flags:

- `VERCEL_ENV=preview`, `MDB_PREVIEW_SUPABASE_ENABLED=1`, `NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED=1`, `NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY=preview-staging`, staging `NEXT_PUBLIC_*` + `SUPABASE_SERVICE_ROLE_KEY` from file (values not recorded).

**Worktree path:** `<scratch>` (isolated; main checkout not modified).

### A/B: P0 module resolution

| Run | `MODULE_NOT_FOUND` for hotfix paths |
|-----|-------------------------------------|
| **Without** two files | `../lib/auth-preview-staging-notice`, `./supabase-config-constants` |
| **With** two files | **None** for those paths |

### Full `npm run build` with two files

| Result | Detail |
|--------|--------|
| Exit | **1** |
| Remaining `Module not found` | `../lib/auth-login-credentials`, creator-upload agreement components/hooks (4), `../lib/creator-upload-agreement-ui`, `@/lib/approved-founding-creator-capabilities` |

**Root cause chain:**

1. Committed `app/page.tsx` references auth-login + creator-upload WIP not in `12f8ed4`.
2. Committed `lib/resolved-account-role.ts` imports `@/lib/approved-founding-creator-capabilities` (untracked WIP).

### Typecheck on committed `supabase-config` + hotfix files

```text
lib/auth-preview-staging-notice.ts — no exported member PREVIEW_STAGING_SUPABASE_PROJECT_REF / resolveBrowserSupabaseProjectSelection
lib/video-private-bucket-policy.ts — no exported member PREVIEW_STAGING_SUPABASE_PROJECT_REF from ./supabase-config
```

**Conclusion:** Two-file hotfix resolves Phase 8V **missing file** errors for constants + auth-notice paths, but **`12f8ed4` cannot compile video/auth preview stack** until `lib/supabase-config.ts` (and likely `lib/supabase-runtime-target.ts`) from WIP lands, plus either revert unrelated `page.tsx` / `resolved-account-role` imports or commit their dependencies.

---

## 7. Exact two-file patch (for authorization)

**Paths only:**

```
lib/supabase-config-constants.ts
lib/auth-preview-staging-notice.ts
```

### Diff: `lib/supabase-config-constants.ts`

```diff
diff --git a/lib/supabase-config-constants.ts b/lib/supabase-config-constants.ts
new file mode 100755
index 0000000..5a3c070
--- /dev/null
+++ b/lib/supabase-config-constants.ts
@@ -0,0 +1,3 @@
+/** Locked production Supabase project (unchanged when isolated mode is off). */
+export const SUPABASE_PROJECT_REF = "aehuszoadgqtbkxsliyy";
+export const SUPABASE_PROJECT_URL = `https://${SUPABASE_PROJECT_REF}.supabase.co`;
```

### Diff: `lib/auth-preview-staging-notice.ts`

See full 62-line addition in `<scratch>` (generated via `git diff --no-index`); matches working-tree file exactly.

**No other paths** in this hotfix.

---

## 8. Vercel status for `12f8ed4` (GitHub API)

| Project (status context) | State | Notes |
|--------------------------|-------|--------|
| Vercel – **music-data-base** | **failure** | Deployment id `dpl_BEi66…` |
| Vercel – **music-data-base-ludd** | **failure** | `dpl_6dbGx8…` |
| Vercel – **music-data-base-pwa-clean-git-baseline-recovered** | **failure** | `dpl_D8yHw…` |
| App \| Default (Apple CI) | success | Unrelated Capacitor/App Store connect |

**GitHub `deployments` environments (sample):** `Production – music-data-base`, `Production – music-data-base-ludd` — both triggered on this SHA after push.

**Inference (not assuming same role):**

| Project | Likely role |
|---------|-------------|
| `music-data-base` | Primary app / production domain candidate — confirm in Vercel dashboard |
| `music-data-base-ludd` | Secondary Production-linked project (name suffix) |
| `music-data-base-pwa-clean-git-baseline-recovered` | Experimental / PWA baseline — treat as **non-authoritative** until mapped |

**No Preview-only project** identified from API labels alone; Preview URLs require dashboard inspection.

---

## 9. Excluded WIP confirmation

Unstaged modified files and untracked paths on main checkout **unchanged** after worktree validation. No `git add`, `commit`, `push`, `reset`, `clean`, or `stash`.

---

## 10. Hotfix authorization packet (two-file commit — preparatory only)

**Authorized when owner accepts partial fix:**

- Adds **only** the two paths in §7.
- **Does not** by itself restore green Vercel builds for `main`.
- **Does not** touch monetization, migrations, or Production Supabase.

**Exact next commands (owner runs when authorized):**

```bash
cd music-data-base-

git add lib/supabase-config-constants.ts lib/auth-preview-staging-notice.ts

git diff --cached --name-only   # must list exactly 2 paths

git commit -m "$(cat <<'EOF'
fix(build): add supabase constants and preview-staging auth notice modules

Restore modules required by the 12f8ed4 video-security RC tree.
EOF
)"

# Do not push until follow-up build plan (8W.2) is approved
```

---

## 11. Recommended continuation (Phase 8W.2 — not executed here)

Choose **one** build-unblock strategy (smallest-first):

1. **Surgical:** Commit `lib/supabase-config.ts` + `lib/supabase-config-constants.ts` + `lib/supabase-runtime-target.ts` (if required by config) **without** unrelated WIP hunks — requires careful `git add -p` or split patch.
2. **Page trim:** Revert committed `page.tsx` / `resolved-account-role.ts` imports that reference unshipped WIP (larger diff, risks RC feature loss).
3. **Bundle WIP:** Second authorized commit adding only the **missing import closure** (auth-login, creator-upload, approved-founding) — broader than video-security RC intent.

Re-run isolated worktree `npm run build` after 8W.2 before pushing to `origin/main`.

---

## 12. Boundaries

No commit, push, deploy, Production access, migration, CDN purge, or destructive git on main. Staging credentials used only locally for Preview-shaped build env. Paid checkout remains locked.