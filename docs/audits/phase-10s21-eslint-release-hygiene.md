# Phase 10S.21 — ESLint triage and release hygiene

**As of:** 2026-12-17  
**Branch:** `fix/phase-10r-private-media-delivery` @ `0f788aa`  
**Boundaries:** Local lint/config fixes only; WIP preserved; no Production/deploy/git push.

**Android P0 (9D hardware):** **NOT_VERIFIED** — unchanged; lint work is **not** a substitute.

---

## 1. Repository baseline

| Item | Value |
|------|--------|
| `HEAD` | `0f788aaa0a3b175d6ce53926ef55d3a1082f0769` |
| WIP | All prior modified/untracked files **preserved**; only **4** targeted paths edited (see §4) |
| ESLint config | `eslint.config.mjs` (Next 16 `eslint-config-next` core-web-vitals + typescript) |
| Lint script | `package.json` → `"lint": "eslint"` |

---

## 2. Lint baseline (trustworthy exit code)

**Command:**

```bash
npm run lint 2>&1 | tee docs/audits/phase-10s21-eslint-full-output.txt
# exit code: 1 (direct npm run lint; do not pipe through tail alone)
```

| Metric | Baseline (10S.21 pre-fix) |
|--------|---------------------------|
| Exit code | **1** |
| Problems | **266** |
| Errors | **75** |
| Warnings | **191** |
| Artifact | [phase-10s21-eslint-full-output.txt](./phase-10s21-eslint-full-output.txt) |

**10S.20 note:** Prior `npm run lint | tail` reported shell exit **0** while ESLint failed — documented and corrected here.

---

## 3. Classification (all 75 baseline errors)

### 3.1 By source area (errors only)

| Bucket | Count | Notes |
|--------|------:|-------|
| `app/page.tsx` | **24** | `react-hooks/set-state-in-effect` — monolith home shell |
| `components/**` | **41** | Mostly `set-state-in-effect`; **8** in `ringtone-marketplace-workspace.tsx` (incl. refs-during-render) |
| `lib/**` (active) | **7** | **6** `use-desktop-media-queue.ts` refs-during-render; **1** `i18n/provider.tsx` set-state-in-effect |
| `app/api/**` | **2** | `prefer-const` — **fixed** §4 |
| `lib/billing/payment-provider.ts` | **1** | `prefer-const` — **fixed** §4 |
| `android/**` | **0** | Not in ESLint scope (native Gradle project) |
| `scripts/**` | **0** errors | **21** warnings (`no-unused-vars`) |
| `tmp/phase8p-rc-isolation/**` | **0** errors | **3** warnings — **out of scope** after `tmp/**` ignore §4 |

### 3.2 By rule (errors)

| Rule | Count (baseline) | Safe auto-fix? |
|------|------------------:|----------------|
| `prefer-const` | **3** | **Yes** — applied |
| `react-hooks/set-state-in-effect` | **~56** | **No** — effect ↔ state refactors; behavior/UX risk |
| `react-hooks/refs-during-render` (message: Cannot access refs during render) | **15** | **No** — render-phase ref reads |
| `react-compiler/immutability` (value cannot be modified) | **1** | **No** — needs compiler-aware fix |

### 3.3 Warnings (191 baseline → 188 after)

| Bucket | ~Count | Typical rules |
|--------|-------:|----------------|
| `app/page.tsx` | 87 | `no-unused-vars`, `exhaustive-deps` |
| `lib/**` | 49 | `no-unused-vars` (incl. `*.test.mjs`) |
| `components/**` | 30 | `no-unused-vars`, hooks deps |
| `scripts/**` | 21 | `no-unused-vars` |
| `tmp/**` (pre-ignore) | 3 | `no-unused-vars` |

Warnings are **release hygiene debt** but do not fail CI unless `--max-warnings 0`. **Not** bulk-fixed in 10S.21.

### 3.4 `tmp/` and ESLint

- `tmp/` is listed in **`.gitignore`** but was **not** in `globalIgnores` before 10S.21.
- **Intended posture:** do **not** lint gitignored isolation trees (same class as `.next/**`, `backups/**`).
- **Action:** add `tmp/**` to `eslint.config.mjs` `globalIgnores` — **path exclusion**, not rule suppression.

---

## 4. Fixes applied (minimal, behavior-neutral)

| File | Change |
|------|--------|
| `eslint.config.mjs` | `globalIgnores`: `tmp/**` |
| `app/api/albums/items/route.ts` | `let videoIds` → `const videoIds` |
| `app/api/ringtones/marketplace/route.ts` | `let rows` → `const rows` |
| `lib/billing/payment-provider.ts` | `let id` → `const id` |

**Not done:** `eslint --fix` repo-wide; React effect refactors; unused-var sweeps on `app/page.tsx`; edits to `tmp/` artifacts or unrelated WIP.

---

## 5. Verification (post-fix)

| Check | Result |
|-------|--------|
| Focused ESLint (changed files) | **0** — `app/api/albums/items/route.ts`, `app/api/ringtones/marketplace/route.ts`, `lib/billing/payment-provider.ts`, `eslint.config.mjs` |
| Full `npm run lint` | **Exit 1** — **260** problems (**72** errors, **188** warnings) — [after artifact](./phase-10s21-eslint-full-output-after.txt), `LINT_EXIT=1` appended |
| `npx tsc --noEmit` | **0** — PASS |
| `npm run verify:capacitor-android` | **0** — 26/26 PASS |
| `node --test lib/billing/stripe-checkout-safety.test.mjs` | **0** — PASS |

### Before / after

| | Errors | Warnings | Problems |
|---|-------:|---------:|---------:|
| Baseline | 75 | 191 | 266 |
| After 10S.21 | **72** | **188** | **260** |
| **Δ** | **−3** | **−3** | **−6** |

**Full lint PASS?** **No** — **72** active-source errors remain (React hooks / compiler rules).

### Remaining error inventory (post-fix, by file)

| Errors | File |
|-------:|------|
| 24 | `app/page.tsx` |
| 8 | `components/ringtone-marketplace/ringtone-marketplace-workspace.tsx` |
| 6 | `lib/use-desktop-media-queue.ts` |
| 2 each | `creator-connect-payout-panel.tsx`, `subscription-billing-panel.tsx`, `language-selector.tsx`, `ringtone-creator-workspace.tsx`, `sponsor-workspace.tsx`, `admin-support-dashboard.tsx`, `support-report-panel.tsx` |
| 1 each | 17 other `components/**` panels + `lib/i18n/provider.tsx` |

Machine summary: [phase-10s21-eslint-summary.json](./phase-10s21-eslint-summary.json).

---

## 6. Release register impact

| Gate | Verdict |
|------|---------|
| Android P0 9D hardware | **NOT_VERIFIED** |
| ESLint full repo | **FAIL** (72 errors) |
| Active API/billing `prefer-const` | **PASS** (fixed) |
| Capacitor Android static verify | **PASS** |
| TypeScript | **PASS** |

**Android public release:** still **ON HOLD** (9D); lint cleanup is **P1 hygiene**, not P0 substitute.

---

## 7. Verdict

| Scope | Verdict |
|-------|---------|
| Baseline + classification | **PASS** |
| Safe fixes + `tmp/` scope | **PASS** |
| Full lint green | **FAIL** (documented) |
| Phase 10S.21 | **PARTIAL PASS** |

---

## 8. Next phase: **10S.22** — suggested Cursor prompt

```text
Phase 10S.22 — React hooks lint remediation (scoped) OR 9D Android hardware execution

Context: 10S.21 PARTIAL PASS. Full lint still 72 errors (set-state-in-effect, refs-during-render).
Android 9D NOT_VERIFIED.

Path A (lint — no layout lock violations):
  Pick ONE bounded surface (e.g. ringtone-marketplace-workspace.tsx OR lib/use-desktop-media-queue.ts);
  refactor effects/refs with tests; re-run npm run lint + verify:layout on that surface only.

Path B (9D — owner):
  Execute phase-9d §4A on Android Chrome; attach §4.1 template evidence.

Boundaries: no app/page.tsx monolith sweep in one phase; no eslint rule disables; no Production writes.
```

---

*End of Phase 10S.21.*