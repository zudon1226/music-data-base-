# Phase 10S.22 — Android 9D acceptance priority + scoped React lint

**As of:** 2026-12-17  
**Branch:** `fix/phase-10r-private-media-delivery` @ `0f788aa`  
**Boundaries:** No Production writes, deploy, credentials, or broad staging. WIP preserved.

---

## Priority 1 — Android 9D physical acceptance

**Verdict (at 10S.22):** **NOT_VERIFIED** — superseded by owner execution **[10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md)** (**Android 9D PASS**).

### Owner handset checklist (Production Chrome only)

Complete on a **physical Android** device. Mark any step not done as **NOT_PERFORMED**.

| # | Step | Pass criterion | Result (owner) |
|---|------|----------------|----------------|
| 1 | **Device ID** — Settings → About phone | Record **model** + **Android version** (+ security patch optional) | **PASS** — SM-A326U (model); OS rev not in audit bundle |
| 2 | Open **Chrome** (stable) → `https://www.digitalmusicdatabase.com` | HTTPS; Production host | **PASS** (implied by Production UI screenshots) |
| 3 | **Sign in** | **9C entitled** beta account (same user as Roll Call ownership) | **PASS** (screenshot — Purchased Ringtones) |
| 4 | Navigate **Ringtones** / library → **Roll Call** | Shows entitlement / download | **PASS** (screenshot) |
| 5 | Tap **Download for Android** | Download completes (no paid flow) | **PASS** (Chrome screenshot) |
| 6 | **Files / Downloads** | `Roll Call.mp3` present (~588 KB) | **PASS** (Samsung Files screenshot) |
| 7 | **Play outside MDB** | Open in Files / VLC / OS player; audio plays | **PASS** (Samsung Music screenshot) |
| 8 | **Persistence** — force-close Chrome, reopen Production | Saved file still present **and** playback | **PASS** (owner attestation) |
| 9 | **Evidence** | Fill fields below; screenshots → owner secure channel (**not** git) | **PASS** — recorded [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) |

**Do not use:** emulator-only, API/curl, desktop browser, or automated tests as 9D substitution.

### Evidence fields (copy to owner channel)

```text
Timestamp (local):
Device model:
Android version:
Chrome version:
Ringtone: Roll Call
Step 1–9 summary: PASS | FAIL | NOT_PERFORMED per step above
Save path:
External playback: PASS | FAIL | NOT_PERFORMED
Persistence: PASS | FAIL | NOT_PERFORMED
Overall Android 9D: PASS | FAIL | INCOMPLETE
Notes (no JWTs / tickets / full URLs):
```

**References:** [phase-9d](./phase-9d-physical-device-ringtone-acceptance.md) §4A/§4.1 · [10S.20](./phase-10s20-android-hardware-acceptance-and-release-preparation.md) §3.

---

## Priority 2 — Scoped lint remediation

### Surface selected

**`components/dashboard/follow-button.tsx`** (1 baseline error; isolated dashboard widget with existing Phase 2 verifier).

**Why this surface (not `app/page.tsx` or ringtone marketplace):**

- Single `react-hooks/set-state-in-effect` finding (vs 8 in marketplace / 24 in `page.tsx`).
- Wired through `scripts/verify-user-dashboard-phase2.mjs` (24 static checks).
- Limited UI scope (follow state chip); no responsive layout lock surfaces.

### Lint finding (before)

| File | Line | Rule | Message |
|------|------|------|---------|
| `follow-button.tsx` | 49 | `react-hooks/set-state-in-effect` | `void refresh()` in `useEffect` — linter treats `refresh` as invoking `setState` from effect body |

**Why it occurs:** `useCallback` + `useEffect(() => { void refresh() })` pattern. `refresh` awaits network then calls `setIsFollowing` / `setIsMutual` / `setFollowerCount`. The React Compiler rule flags **calling a function from an effect that contains setState**, even when updates happen after `await`.

**State lifecycle (before):**

1. Mount with `initialFollowing` / `initialMutual` / `initialFollowerCount` props → local state.
2. Effect runs → `refresh()` → GET `/api/follows` → setState on success.
3. Toggle → POST `/api/follows` → setState from response (unchanged).

### Correction (behavior-preserving)

1. Inline mount fetch inside `useEffect` with **`cancelled`** cleanup flag (no `refresh()` invoked from effect).
2. Apply setState only after `await` when `!cancelled`.
3. Extract **`parseFollowApiState`** (`lib/dashboard/parse-follow-api-state.ts`) shared by mount fetch and toggle POST parsing.

**No** eslint disables; **no** rule config changes.

### Tests added

| Artifact | Purpose |
|----------|---------|
| `lib/dashboard/parse-follow-api-state.test.mjs` | Unit tests for API body normalization |
| `scripts/verify-user-dashboard-phase2.mjs` | Re-run — **24/24 PASS** (unchanged contract) |

### Verification

| Check | Result |
|-------|--------|
| `npx eslint components/dashboard/follow-button.tsx --max-warnings 0` | **0** — PASS |
| `node --test lib/dashboard/parse-follow-api-state.test.mjs` | **2/2** PASS |
| `node scripts/verify-user-dashboard-phase2.mjs` | **24/24** PASS |
| `npx tsc --noEmit` | **0** — PASS |
| Full `npm run lint` | **Exit 1** — **259** problems (**71** errors, **188** warnings) |

### Lint delta (full repo)

| | Errors | Warnings |
|---|-------:|---------:|
| Post [10S.21](./phase-10s21-eslint-release-hygiene.md) | 72 | 188 |
| Post 10S.22 | **71** | **188** |
| **Δ** | **−1** | **0** |

**Remaining active-source errors (71):** `app/page.tsx` (24), `components/**` (40), `lib/**` (7) — same rule families as 10S.21.

---

## Overall verdict (10S.22)

| Workstream | Verdict |
|------------|---------|
| Android 9D execution | **PASS** — see [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) |
| FollowButton lint remediation | **PASS** |
| Full ESLint green | **FAIL** |
| Android public release | **ON HOLD** (P0-2) |
| Phase 10S.22 | **PARTIAL PASS** |

---

## Next phase: **10S.23** — suggested Cursor prompt

```text
Phase 10S.23 — Android 9D evidence intake OR next single-component lint

Path A (owner — preferred for release):
  Owner completes phase-10s22 § Priority 1 checklist on physical Android.
  Paste completed evidence template (no secrets); update android-public-release-master-audit P0-2 to PASS or FAIL.

Path B (lint — one component only):
  Remediate ONE of: components/account/blocked-users-panel.tsx (1 error) OR
  components/dashboard/activity-feed-panel.tsx (1 error) using same effect/cancel pattern as FollowButton;
  add focused test; eslint + tsc; report full-repo error count.

Boundaries: no app/page.tsx monolith; no Production writes; preserve WIP.
```

---

*End of Phase 10S.22.*