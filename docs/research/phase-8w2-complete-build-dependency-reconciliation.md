# Phase 8W.2 — Complete remote-build dependency reconciliation

**Date:** 2026-12-14  
**Base SHA:** `12f8ed419b814b5c080bda70c5712229ee78f08d` (`main`, matches `origin/main`)  
**Status:** Dependency closure identified and validated in an **isolated worktree**. **No commit, push, or deploy** in this phase. Main-checkout WIP preserved byte-for-byte.

---

## 1. Git state (main checkout `music-data-base-/`)

| Check | Result |
|-------|--------|
| Branch | `main` |
| `HEAD` | `12f8ed419b814b5c080bda70c5712229ee78f08d` |
| Staging / commit | **Nothing staged** |
| Worktree discipline | No reset, clean, stash, checkout of tracked files, or overwrite of WIP |

### Modified paths (13)

```
 M app/api/upload-audio/route.ts
 M components/auth-password-field.tsx
 M lib/auth-session.ts
 M lib/desktop-media-queue.ts
 M lib/founding-access.ts
 M lib/legal-acceptance-service.ts
 M lib/server-supabase.ts
 M lib/song-storage-path.ts
 M lib/supabase-auth-client.ts
 M lib/supabase-config.ts
 M lib/upload-lock-server.ts
 M next-env.d.ts
 M scripts/verify-desktop-regression-lock.mjs
```

### Untracked paths (27 entries in `git status --short`)

```
?? components/legal/creator-upload-agreement-acceptance-control.tsx
?? components/upload/
?? docs/audits/
?? docs/research/mdb-biometric-auth-and-offline-playback-audit.md
?? docs/research/phase-8s-commit-execution-result.md
?? docs/research/phase-8t-post-commit-integrity-and-push-readiness.md
?? docs/research/phase-8u-authorized-push-verification.md
?? docs/research/phase-8v-preview-release-preparation.md
?? docs/research/phase-8w1-hotfix-validation.md
?? lib/approved-founding-creator-capabilities.test.mjs
?? lib/approved-founding-creator-capabilities.ts
?? lib/auth-login-credentials.test.mjs
?? lib/auth-login-credentials.ts
?? lib/auth-preview-staging-notice.ts
?? lib/creator-upload-agreement-client.test.mjs
?? lib/creator-upload-agreement-client.ts
?? lib/creator-upload-agreement-ui.ts
?? lib/supabase-auth-client-surface.test.mjs
?? lib/supabase-config-constants.ts
?? lib/supabase-preview-staging.test.mjs
?? lib/supabase-runtime-public-urls.test.mjs
?? lib/supabase-runtime-target.ts
?? scripts/compare-staging-direct-auth.mjs
?? scripts/verify-auth-login-submit.mjs
?? scripts/verify-staging-browser-login.mjs
?? scripts/verify-staging-firefox-login.mjs
?? scripts/verify-staging-runtime-selection.mjs
```

*(This document is added as an untracked research file; it does not alter the above inventory until explicitly committed later.)*

---

## 2. Root cause (why `12f8ed4` cannot remote-build)

The Phase 8S RC commit is **internally inconsistent**: committed importers reference **missing files** and **missing exports** on committed `lib/supabase-config.ts`.

At `12f8ed4`, committed `lib/supabase-config.ts` (~309 lines) exports only the **legacy production-locked** surface (`SUPABASE_PROJECT_REF`, URL readers, login URL). It does **not** export `PREVIEW_STAGING_*`, `resolveBrowserSupabaseProjectSelection`, `resolveServerSupabaseProjectSelection`, or `resolveSupabaseAuthStorageKey`.

Committed video-security modules **require** those preview-staging symbols:

| Committed module | Missing at `12f8ed4` |
|------------------|----------------------|
| `lib/video-private-bucket-policy.ts` | `./supabase-config-constants`, `PREVIEW_STAGING_SUPABASE_PROJECT_REF` from `./supabase-config` |
| `lib/video-playback-staging-server.ts` | same + `resolveServerSupabaseProjectSelection` |
| `lib/video-signed-playback-client.ts` | `resolveBrowserSupabaseProjectSelection` |
| `app/page.tsx` | `lib/auth-preview-staging-notice`, `lib/auth-login-credentials`, creator-upload UI (4 paths), `lib/creator-upload-agreement-ui`, `describeBrowserSupabaseAuthSurface` from `lib/supabase-auth-client` |
| `lib/resolved-account-role.ts` | `@/lib/approved-founding-creator-capabilities` |

Phase 8W.1 proved the **two-file** hotfix (`supabase-config-constants` + `auth-preview-staging-notice`) resolves only part of this graph.

---

## 3. Missing modules and direct importers (at `12f8ed4`)

| Missing module | Direct importers (committed) | Notes |
|----------------|------------------------------|-------|
| `lib/supabase-config-constants.ts` | `video-private-bucket-policy`, `video-playback-staging-server` | WIP also pulls this into `supabase-config` |
| Preview resolver exports on `lib/supabase-config.ts` | `video-*`, `auth-preview-staging-notice`, `supabase-auth-client` (WIP), `video-signed-playback-client` | Requires WIP `supabase-config.ts` + `supabase-runtime-target.ts` |
| `lib/auth-preview-staging-notice.ts` | `app/page.tsx` | |
| `lib/auth-login-credentials.ts` | `app/page.tsx` | |
| `lib/creator-upload-agreement-ui.ts` | `app/page.tsx` + creator-upload components | |
| `components/legal/creator-upload-agreement-acceptance-control.tsx` | `app/page.tsx` | |
| `components/upload/creator-upload-agreement-submit-notice.tsx` | `app/page.tsx` | |
| `components/upload/creator-upload-agreement-upload-error.tsx` | `app/page.tsx` | |
| `components/upload/use-creator-upload-agreement-status.ts` | `app/page.tsx` | |
| `lib/approved-founding-creator-capabilities.ts` | `lib/resolved-account-role.ts` | |
| `describeBrowserSupabaseAuthSurface` on `lib/supabase-auth-client.ts` | `app/page.tsx` | Export exists only in WIP auth-client |
| Staging-aware `resolveSupabaseAuthStorageKey` | `lib/auth-session.ts` (WIP) | RC `auth-session` compiles but uses **production** storage key label always; WIP aligns key with selected Supabase project |

**Not required for module closure** (present as untracked WIP but **no committed importer** in this graph): `scripts/verify-staging-*.mjs`, `lib/supabase-runtime-public-urls.test.mjs`, `docs/audits/`, modified `lib/server-supabase.ts`, `lib/founding-access.ts`, `lib/legal-acceptance-service.ts` (committed `legal-acceptance-service` at `12f8ed4` does not import `creator-upload-agreement-ui`), upload API route WIP, etc.

---

## 4. Transitive dependency graph (minimal closure)

Seeds: `app/page.tsx`, `lib/resolved-account-role.ts`, `lib/video-private-bucket-policy.ts`, `lib/video-playback-staging-server.ts`, `lib/auth-preview-staging-notice.ts`, `lib/supabase-config-constants.ts`.

After applying the **14-file patch** (§6), a BFS over local/`@/` imports from those seeds reported **zero unresolved local modules** (~255 reachable application files; excludes `node_modules`).

```mermaid
flowchart TB
  subgraph page["app/page.tsx (committed)"]
    P[page]
  end
  subgraph authUX["Auth / preview UX"]
    APN[auth-preview-staging-notice]
    ALC[auth-login-credentials]
    SAC[supabase-auth-client WIP]
    AS[auth-session WIP]
  end
  subgraph creator["Creator upload agreement (committed imports)"]
    CUI[creator-upload-agreement-ui]
    CUC[creator-upload-agreement-client]
    ACC[creator-upload-agreement-acceptance-control]
    SN[creator-upload-agreement-submit-notice]
    UE[creator-upload-agreement-upload-error]
    HOOK[use-creator-upload-agreement-status]
  end
  subgraph video["Video security RC (committed)"]
    VBP[video-private-bucket-policy]
    VPS[video-playback-staging-server]
    VSC[video-signed-playback-client]
  end
  subgraph config["Supabase runtime selection"]
    CONST[supabase-config-constants]
    RT[supabase-runtime-target]
    CFG[supabase-config WIP]
  end
  subgraph roles["Account roles"]
    RAR[resolved-account-role]
    AFC[approved-founding-creator-capabilities]
    FA[founding-access committed]
    CSU[creator-self-signup committed]
  end
  P --> APN & ALC & SAC & ACC & SN & UE & HOOK & CUI & AS
  RAR --> AFC --> CSU & FA
  ACC & SN & UE & HOOK --> CUI
  HOOK --> CUC --> CUI
  APN & SAC & VBP & VPS & VSC --> CFG
  VBP & VPS --> CONST
  CFG --> CONST & RT
  SAC --> CFG
  AS --> CFG
```

**Package / alias dependencies:** Standard Next/React/Supabase stack unchanged; path alias `@/` → project root (as in `tsconfig.json`).

---

## 5. Candidate file provenance and behavior review

| File | In `12f8ed4`? | Provenance | AuthZ / security impact |
|------|---------------|------------|-------------------------|
| `lib/supabase-config-constants.ts` | No | **Byte-identical** to parent clone `music-data-base-clone/lib/` | Locks production ref constant only; no secrets |
| `lib/supabase-runtime-target.ts` | No | **Byte-identical** to parent clone | **Blocks** isolated Supabase E2E flags on Vercel / `NODE_ENV=production` |
| `lib/supabase-config.ts` | Yes (legacy) | Main WIP; **differs from parent** by ~3 lines (storage-origin host handling); **+470 / −34** vs `12f8ed4` | Adds preview-staging gates: paired flags, staging ref lock (`jzlegcbotqfzevtczwhx`), JWT/ref validation, production tier rejects preview flags; does **not** auto-enable production staging |
| `lib/supabase-auth-client.ts` | Yes (partial) | Main WIP (+91 lines) | Browser client follows `resolveBrowserSupabaseProjectSelection()`; staging requires validated anon JWT |
| `lib/auth-session.ts` | Yes (partial) | Main WIP (+11/−) | `resolveSupabaseAuthStorageKey()` delegates to config — **prevents production auth bucket key while on staging project** |
| `lib/auth-preview-staging-notice.ts` | No | Parent clone identical | UX copy + `isPreviewStagingBrowserAuth()` only |
| `lib/auth-login-credentials.ts` | No | Parent clone identical | DOM form helpers; no credential storage |
| `lib/approved-founding-creator-capabilities.ts` | No | Parent clone identical | **Tightens** role resolution for approved founding members (explicit capability map); used by committed `resolved-account-role` |
| `lib/creator-upload-agreement-ui.ts` | No | Parent clone identical | Policy version strings / block messages |
| `lib/creator-upload-agreement-client.ts` | No | Parent clone identical | Client fetch helper for agreement status API |
| `components/legal/creator-upload-agreement-acceptance-control.tsx` | No | Main untracked (matches parent pattern) | UI control; server enforcement remains elsewhere |
| `components/upload/*` (3 files) | No | Main untracked | Upload UX only; already imported by committed `page.tsx` |

### `lib/supabase-config.ts` WIP — scope beyond “preview resolver”

The WIP file is large because it **centralizes** concerns the RC modules already assume:

1. **Required for RC:** preview-staging selection (`resolveBrowser/ServerSupabaseProjectSelection`), `PREVIEW_STAGING_*`, `readBrowserBuildIdentity`, deployment tier gates, JWT/ref parity checks for staging keys.
2. **Required transitively:** import of `./supabase-runtime-target` (isolated E2E guardrails used at module load).
3. **Coherence with auth:** `resolveSupabaseAuthStorageKey` export (pairs with `auth-session` WIP).
4. **Existing production helpers retained:** anon/service key readers, library route key selection — largely evolved from committed `12f8ed4` body, not a unrelated feature dump.

**Deliberately not copied:** entire unrelated WIP surface (`server-supabase`, `founding-access`, upload-lock, etc.). **Do not** paste the full WIP file into a hotfix without review, but for `12f8ed4` the committed video stack **already depends** on this resolver surface; a smaller shim would duplicate the same policy logic.

**Parent clone delta:** Main WIP `supabase-config.ts` vs parent `music-data-base-clone/lib/supabase-config.ts` differs slightly (parent has extra `hostname.endsWith(".supabase.co")` branch in one storage-origin helper). Evaluate that hunk before a future merge; not required to unblock import closure.

---

## 6. Minimal proposed patch inventory (14 files)

These are the **smallest set** verified in isolation to clear **all** local `Module not found` / missing-export errors for the RC import graph. **Tests and scripts are not required for `next build`** but should follow in a separate commit (§9).

```
lib/supabase-config-constants.ts
lib/supabase-runtime-target.ts
lib/supabase-config.ts
lib/supabase-auth-client.ts
lib/auth-session.ts
lib/auth-preview-staging-notice.ts
lib/auth-login-credentials.ts
lib/approved-founding-creator-capabilities.ts
lib/creator-upload-agreement-ui.ts
lib/creator-upload-agreement-client.ts
components/legal/creator-upload-agreement-acceptance-control.tsx
components/upload/creator-upload-agreement-submit-notice.tsx
components/upload/creator-upload-agreement-upload-error.tsx
components/upload/use-creator-upload-agreement-status.ts
```

| # | Why it is required |
|---|-------------------|
| 1–2 | Direct imports from committed video policy modules |
| 3 | Exports preview-staging API used by committed video + notice + auth-client |
| 4 | `describeBrowserSupabaseAuthSurface` + staging-aware browser client (committed `page.tsx`) |
| 5 | Staging-correct GoTrue storage key (pairs with 3; avoids cross-project session bleed) |
| 6–7 | Committed `page.tsx` imports |
| 8 | Committed `resolved-account-role.ts` import |
| 9–14 | Committed `page.tsx` creator-upload agreement wiring (already part of shipped UI graph) |

---

## 7. Isolated validation

### Worktree

| Item | Value |
|------|-------|
| Path | `<scratch>` |
| Git | Detached `12f8ed4` |
| Patch | Copied **only** the 14 files from main-checkout WIP (main tree untouched) |
| Env | Symlink to main-checkout `.env.staging.local` (staging ref + Preview flags; **values not recorded**) |
| Synthetic Preview | `VERCEL_ENV=preview`, `NODE_ENV=production` for build |

### Install

| Step | Result |
|------|--------|
| `npm ci` | **PASS** (Node v20.20.2; package engines warn `>=22`) |

### `npm run build` / `npx next build`

| Stage | Result |
|-------|--------|
| Turbopack compile | **PASS** (~52s) — **no** `Module not found` |
| Next.js TypeScript | **FAIL** — `app/page.tsx` lines ~6455, ~6466, ~6467 |

**Failure is independent of the dependency patch:** handlers use React `KeyboardEvent` on `window.addEventListener("keydown", …)` (DOM expects `globalThis.KeyboardEvent`). Same debt documented in Phase 8W.1 on the full WIP checkout (4 TS errors, all in `page.tsx`). **Committed** `app/page.tsx` at `12f8ed4` contains this pattern; fixing it is a **separate minimal commit** (e.g. annotate handlers as `globalThis.KeyboardEvent`), not part of the 14-file closure.

### `npx tsc --noEmit` (patched worktree, staging env)

Same `page.tsx` keyboard listener errors (multiple sites). No new errors reported in the 14 added paths once modules resolve.

### Focused tests (patched worktree unless noted)

| Suite | Result | Notes |
|-------|--------|-------|
| `lib/video-private-bucket-policy.test.mjs` | **PASS** | jiti |
| `lib/staging-video-storage-security-gate.test.mjs` | **PASS** | |
| `lib/require-video-upload-access.test.mjs` | **PASS** | |
| `lib/supabase-preview-staging.test.mjs` | **PASS** | jiti + staging env |
| `lib/supabase-auth-client-surface.test.mjs` | **PASS** | jiti |
| `lib/auth-login-credentials.test.mjs` | **PASS** | jiti |
| `lib/upload-storage-path-guard.test.mjs` | **PASS** | jiti |
| `lib/video-signed-playback-enablement.test.mjs` | **FAIL** | Assertion with staging env snapshot (investigate env pairing / module cache; not a missing-file issue) |
| `lib/approved-founding-creator-capabilities.test.mjs` | **Not run cleanly** | jiti without Next `paths` (`@/lib/creator-self-signup`) — harness limitation; run via `next build` / existing verify scripts |
| `lib/creator-upload-agreement-client.test.mjs` | **Not run cleanly** | Same `@/` jiti limitation |

**Conclusion:** Dependency closure restores **compile** and module resolution; **production build still fails TypeScript** until `page.tsx` keyboard typing is fixed. Vercel failures on `12f8ed4` may have failed earlier (resolution) and/or on the same TS gate.

### Secret / env-file scan (patch `lib/` + components only)

| Pattern | Count in patch sources |
|---------|-------------------------|
| `eyJ…` JWT literals | **0** |
| `sk_live` / `sk_test` | **0** |
| `sb_secret_` string mentions | **8** (error-message text in `supabase-config.ts` only) |

No `.env` files added to the patch. Staging credentials loaded only in the isolated worktree via existing gitignored `.env.staging.local`.

---

## 8. Vercel project mapping (`12f8ed4`)

Observed via GitHub commit statuses and deployments API (**no tokens recorded**):

| GitHub status context | Deployment ID (inspect) | GitHub `deployments` environment label | Inferred role | Confidence |
|-----------------------|-------------------------|----------------------------------------|---------------|------------|
| **Vercel – music-data-base** | `dpl_BEi66qWEQEdjdE8UjPDajeAnG69P` | **Production – music-data-base** | Primary linked project; **likely** serves `www.digitalmusicdatabase.com` | Medium — confirm custom domain in Vercel dashboard |
| **Vercel – music-data-base-ludd** | `dpl_6dbGx8pdRjRyqJEDRgRgReuf9nJ5` | **Production – music-data-base-ludd** | Second Production-linked project (alternate or legacy Production slot) | Medium |
| **Vercel – music-data-base-pwa-clean-git-baseline-recovered** | `dpl_D8yHwHoKos2NE12FrNZ9yWnfskKz` | **No matching `deployments` row** in sampled API response for this SHA | Experimental / PWA baseline; **candidate Preview-only** or duplicate hook | Low — dashboard required |

**Unresolved uncertainty**

- Which of the two “Production – …” projects owns the canonical `digitalmusicdatabase.com` domain.
- Whether the third project is Preview-only or also attempts `main` Production builds.
- Exact Vercel build failure step for `12f8ed4` (module resolution vs TypeScript) without authenticated `vercel inspect … --logs`.

**Phase 8W.2 did not** change Vercel settings, env vars, or trigger deployments.

---

## 9. Recommended commit sequence (authorize separately)

Keep WIP splits aligned with production-first workflow: **smallest verifiable commits**, no unrelated Phase 8 upload/auth WIP.

| Order | Commit purpose | Paths (exact) | Rationale |
|-------|----------------|---------------|-----------|
| **1** | Remote-build dependency closure | 14 files in §6 | Restores internal consistency of `12f8ed4` importers |
| **2** | Unit tests for new modules | `lib/supabase-preview-staging.test.mjs`, `lib/supabase-auth-client-surface.test.mjs`, `lib/auth-login-credentials.test.mjs`, `lib/approved-founding-creator-capabilities.test.mjs`, `lib/creator-upload-agreement-client.test.mjs` | Lock preview resolver + auth UX; no product behavior change |
| **3** | TypeScript build unblock | `app/page.tsx` — `globalThis.KeyboardEvent` on window keydown handlers (~4 sites) | Required for `next build` TS phase; orthogonal to video security |
| **4** | Research | `docs/research/phase-8w2-complete-build-dependency-reconciliation.md` (+ optional pointer from Phase 8V/W.1) | Audit trail |

**Do not include in hotfix commits:** `app/api/upload-audio/route.ts`, `lib/server-supabase.ts`, `lib/founding-access.ts`, `lib/legal-acceptance-service.ts`, `lib/upload-lock-server.ts`, staging verify scripts, migration changes, or monetization toggles.

After commit **1–3**: push only when authorized; validate **Preview** deployment with staging Supabase env (§3 of Phase 8V); keep Production gated per Phase 8N until migration + owner sign-off.

---

## 10. Security and behavior summary

| Area | Assessment |
|------|------------|
| Preview vs Production separation | WIP `supabase-config` + `runtime-target` **fail closed** on partial flags, wrong JWT ref, and isolated E2E on Vercel/production |
| Staging ref lock | `PREVIEW_STAGING_SUPABASE_PROJECT_REF` = `jzlegcbotqfzevtczwhx` only when preview path authorized |
| Production accidental staging | Server resolver rejects preview staging when `VERCEL_ENV=production` |
| Account roles | `approved-founding-creator-capabilities` **narrows** capability derivation for approved founding rows — aligns with committed `resolved-account-role` intent |
| Creator upload agreement UI | Surfaces acceptance UX already referenced by committed `page.tsx`; does not bypass server-side gates |
| Auth storage | `auth-session` WIP prevents reusing production `sb-aehu…-auth-token` key when browser runs in preview-staging mode |

**No weakening** of RLS assumptions, beta payment locks, or Production DB access is introduced by the 14-file closure, provided Preview env vars are set only on Preview deployments.

---

## 11. Phase 8W.2 outcome

| Goal | Result |
|------|--------|
| Full missing dependency map | **Complete** (§3–4) |
| Minimal patch | **14 files** (§6) — not the Phase 8W.1 two-file set |
| Isolated clean-tree build | **Module resolution PASS**; **TS FAIL** on pre-existing `page.tsx` keyboard types |
| Preserve main WIP | **Yes** |
| Vercel mapping | **Partial** (§8) |

**Remaining work before Preview sign-off:** authorized commits §9, confirm Vercel project/domain mapping with owner, re-run `npm run build` on pushed SHA, then Preview HTTP probes with staging configuration only.