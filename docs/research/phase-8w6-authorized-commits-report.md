# Phase 8W.6 — Authorized commits A → B → C

**Date:** 2026-12-14  
**Authorization:** Phase 8W.4 + 8W.5 exact manifests and §2.1 exclusions  
**Push / deploy / Production / `cap sync`:** **Not performed**

---

## 1. Starting vs ending Git state

| Item | Expected at task start | Actual when this instruction ran |
|------|------------------------|----------------------------------|
| Branch | `main` | `main` |
| Local `HEAD` | `12f8ed4…` (per instruction) | **`eccc4fa…`** — **A → B → C already applied** in prior authorized execution |
| `origin/main` | `12f8ed4…` | `12f8ed4…` (unchanged; **no push**) |

**Action taken:** Did **not** create duplicate commits. Re-verified manifests, exclusions, history, and post-commit validation on current `HEAD` `eccc4fa`.

### Ending state

| Item | Value |
|------|--------|
| `HEAD` | `eccc4fae7bd0a10328a59f272a3d79e665f9172d` |
| `origin/main` | `12f8ed419b814b5c080bda70c5712229ee78f08d` |
| Uncommitted entries | **29** `git status --short` lines (unrelated WIP + research docs) |

---

## 2. Sequential commits (verified)

```
eccc4fa feat(native): Phase A1 biometric session unlock on Capacitor
2393a96 fix(auth): keyboard typing, password field, and Phase 8W test harness
9d93d96 feat(auth): add Phase 8W Supabase preview-staging dependency closure
12f8ed4 feat(security): private videos signed playback and staging storage guard
```

### Commit A

| Field | Value |
|-------|--------|
| SHA | `9d93d965f44fddc35131b2dc5eca52107e735cdf` |
| Parent | `12f8ed419b814b5c080bda70c5712229ee78f08d` |
| Subject | feat(auth): add Phase 8W Supabase preview-staging dependency closure |

**Paths (14):**  
`components/legal/creator-upload-agreement-acceptance-control.tsx`, `components/upload/creator-upload-agreement-submit-notice.tsx`, `components/upload/creator-upload-agreement-upload-error.tsx`, `components/upload/use-creator-upload-agreement-status.ts`, `lib/approved-founding-creator-capabilities.ts`, `lib/auth-login-credentials.ts`, `lib/auth-preview-staging-notice.ts`, `lib/auth-session.ts`, `lib/creator-upload-agreement-client.ts`, `lib/creator-upload-agreement-ui.ts`, `lib/supabase-auth-client.ts`, `lib/supabase-config-constants.ts`, `lib/supabase-config.ts`, `lib/supabase-runtime-target.ts`

**Staged-diff verification:** `lib/auth-session.ts` / `lib/supabase-auth-client.ts` = **8W-only** (preview-staging key + browser selection; **no** biometric imports, **no** `invalidateDesktopSupabaseAuthClient`). Matches 8W.5 Commit A.

**§2.1 exclusions:** No `upload-audio`, `founding-access`, staging scripts, or `public-beta-*` paths in tree.

---

### Commit B

| Field | Value |
|-------|--------|
| SHA | `2393a963f4cafc3fbfe71de0651e23c0d8a19d04` |
| Parent | `9d93d965f44fddc35131b2dc5eca52107e735cdf` |
| Subject | fix(auth): keyboard typing, password field, and Phase 8W test harness |

**Paths (12):**  
`app/page.tsx`, `components/auth-password-field.tsx`, `lib/test-ts-jiti.mjs`, `lib/supabase-preview-staging.test.mjs`, `lib/supabase-auth-client-surface.test.mjs`, `lib/auth-login-credentials.test.mjs`, `lib/approved-founding-creator-capabilities.test.mjs`, `lib/creator-upload-agreement-client.test.mjs`, `lib/upload-metadata-idempotency.test.mjs`, `lib/upload-storage-path-guard.test.mjs`, `lib/video-signed-playback-enablement.test.mjs`, `lib/video-signed-playback-enablement-prod-synthetic.test.mjs`

**`app/page.tsx` hunk evidence (commit B only):**

```diff
-        const onKeyDown = (event: KeyboardEvent) => {
+        const onKeyDown = (event: globalThis.KeyboardEvent) => {
```

(two occurrences — playlist + album Escape handlers)

**No** `Biometric*` lines in commit B. Creator-upload imports remain as on `12f8ed4` / `9d93d96` HEAD — **not** part of B diff.

**Hunk allocation method (deviation note):** Interactive `git add -p` was not available in the agent environment. Commit B `app/page.tsx` was staged via **index blob** from `HEAD` + keyboard substitution (equivalent to 8W.5 keyboard-only allocation). Shared auth files were **not** in commit B.

---

### Commit C

| Field | Value |
|-------|--------|
| SHA | `eccc4fae7bd0a10328a59f272a3d79e665f9172d` |
| Parent | `2393a963f4cafc3fbfe71de0651e23c0d8a19d04` |
| Subject | feat(native): Phase A1 biometric session unlock on Capacitor |

**Paths (25):**  
`android/app/src/main/AndroidManifest.xml`, `app/page.tsx`, `components/biometric/*` (3), `ios/App/App/Info.plist`, `lib/auth-session.ts`, `lib/biometric-session/*` (8), `lib/biometric-session.test.mjs`, `lib/desktop-auth-state.tsx`, `lib/supabase-auth-client.ts`, `lib/supabase-auth-storage.ts`, `lib/supabase-singleton-reset.ts`, `package.json`, `package-lock.json`, `scripts/verify-capacitor-android-foundation.mjs`, `scripts/verify-capacitor-ios-foundation.mjs`, `scripts/verify-capacitor-ios-foundation.test.mjs`

**Includes:** dual-platform iOS verifier fix (8W.5), `scripts/verify-capacitor-ios-foundation.test.mjs`, Session typing in `lib/biometric-session/service.ts` and `session-payload.ts`, biometric `app/page.tsx` wrapper/settings hunks.

**Monetization:** No `public-beta-*` files in any of A/B/C trees.

---

## 3. Shared-file sequencing (8W.5 §3)

| File | A | B | C |
|------|---|---|---|
| `lib/auth-session.ts` | 8W storage key delegation | — | Biometric memory / logout wipe |
| `lib/supabase-auth-client.ts` | 8W preview browser client | — | `invalidateDesktopSupabaseAuthClient` |
| `app/page.tsx` | — (upload wiring @ RC) | Keyboard ×2 only | Biometric bootstrap / gate / settings |

---

## 4. Remaining uncommitted WIP (preserved)

**Modified:** `app/api/upload-audio/route.ts`, `lib/desktop-media-queue.ts`, `lib/founding-access.ts`, `lib/legal-acceptance-service.ts`, `lib/server-supabase.ts`, `lib/song-storage-path.ts`, `lib/upload-lock-server.ts`, `scripts/verify-desktop-regression-lock.mjs`

**Untracked:** `docs/audits/`, `docs/research/*` (8s–8w6, A1/A2), `lib/supabase-runtime-public-urls.test.mjs`, `scripts/verify-staging-*.mjs`, `scripts/compare-staging-direct-auth.mjs`, `scripts/verify-auth-login-submit.mjs`

**§2.1 excluded paths were not committed.**

---

## 5. Post-commit validation (`HEAD=eccc4fa`)

Environment: `.env.staging.local`, `VERCEL_ENV=preview`, `STAGING_REF_CHECK=jzlegcbotqfzevtczwhx`.  
Exit codes from tool directly (logs under `<scratch>`).

| Command | Exit |
|---------|------|
| `npm run verify:biometric-session` | **0** |
| 10× `node lib/*.test.mjs` (8W + A1 + harness) | **0** |
| `tsc --noEmit` | **0** |
| ESLint 15 repair paths (no `page.tsx`) | **0** |
| ESLint 16 paths + `app/page.tsx` | **1** — **99** problems (**24** errors, **75** warnings) = **baseline @ `12f8ed4`**, not a new closure regression |
| `npm run build` | **0** |
| `npm run verify:capacitor-android` | **0** |
| `npm run verify:capacitor-ios` | **0** (27/27) |

---

## 6. Blockers / next authorized steps

1. **Push** `main` (`12f8ed4..eccc4fa`) — separate authorization.  
2. **Preview deploy** + staging ref check on device.  
3. **`npx cap sync`** — after push validation.  
4. **Device biometric QA** — not covered by mocks.

---

## 7. Confirmation

- Three commits **A → B → C** match 8W.5 manifests; §2.1 exclusions respected.  
- **No** staging, amend, reset, or second commit series in this re-run.  
- **No** monetization lock changes in committed diffs.