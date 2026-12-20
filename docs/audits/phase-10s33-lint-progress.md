# Phase 10S.33 — Remaining lint audit & single-file fix

**Branch:** `fix/phase-10r-private-media-delivery` @ `0f788aa`

---

## Baseline (pre-change)

| Command | Exit | Errors | Warnings |
|---------|------|--------|----------|
| `npm run lint` | **1** | **66** | **188** |

---

## Error inventory (66 total)

Grouped by **file** (error lines in ESLint output):

| Errors | File | Notes |
|--------|------|--------|
| 24 | `app/page.tsx` | `set-state-in-effect` — **out of scope** (monolith; layout/player risk) |
| 8 | `components/ringtone-marketplace/ringtone-marketplace-workspace.tsx` | refs + effect — entitlement/checkout adjacent |
| 6 | `lib/use-desktop-media-queue.ts` | refs during render — global queue |
| 2 | `components/billing/*` (2 files) | payment — **excluded** |
| 2 | `components/language-selector.tsx` | **excluded** — responsive stability lock |
| 2 | `components/sponsor/sponsor-workspace.tsx` | sponsor/checkout adjacent |
| 2 | `components/support/*` (2 files) | admin support |
| 1 each | `biometric-session-settings-panel`, `ringtone-review-queue`, `ringtone-creator-workspace`, `user-profile-dashboard`, `lib/i18n/provider.tsx`, auth/desktop libs, etc. | **excluded** per 10S.33 security/auth/billing/private-media guidance |
| 1 | `components/podcasts/PodcastListeningControls.tsx` | `set-state-in-effect` — **selected** |
| 1 each | `PodcastEpisodeWorkspace`, `PodcastShowWorkspace`, `platform-control-center`, `test-account-cleanup-center`, `desktop-floating-action-menu`, `desktop-media-grid-card`, `admin-sponsor-panel` | **deferred** — auth/admin or refs |

**Rule families (approximate):** most errors are `react-hooks/set-state-in-effect`; smaller sets are `refs` / `exhaustive-deps` / one `immutability`.

---

## Candidate selected

**File:** `components/podcasts/PodcastListeningControls.tsx`  
**Rule:** `react-hooks/set-state-in-effect` — `closeMenu()` inside `useEffect` when `collapsed` changes.  
**Risk:** Low — UI-only podcast player chrome; no auth, payment, or storage.

---

## Change (behavior)

- Removed collapse `useEffect`.
- On `collapsed` transition **false → true**, clear `openMenu` during render via `prevCollapsed` sync (React “adjust state when props change” pattern) — same user-visible outcome as closing the menu when collapsing.
- Menu positioning effect unchanged (resize/scroll listeners).

---

## Verification

| Command | Exit |
|---------|------|
| `npx eslint components/podcasts/PodcastListeningControls.tsx --max-warnings 0` | **0** |
| `node scripts/verify-podcast-phase1.mjs` | **0** |
| `node scripts/verify-podcast-phase2g.mjs` | **0** |
| `npm run lint` (final) | **1** — **65** errors, **188** warnings |

---

## Delta

| | Errors | Warnings |
|---|--------|----------|
| Baseline | 66 | 188 |
| Final | **65** | 188 |
| Δ | **−1** | 0 |

---

## Next safest candidates (if continuing lint-only)

1. `components/podcasts/PodcastEpisodeWorkspace.tsx` (1 effect error)  
2. `components/podcasts/PodcastShowWorkspace.tsx` (1)  
3. `components/desktop-floating-action-menu.tsx` (1) — confirm not in layout lock before touch  
4. `components/sponsor/admin-sponsor-panel.tsx` (1) — admin-only  

**Avoid without owner sign-off:** billing, ringtone marketplace/review, biometric settings, auth libs, `app/page.tsx`.

---

*End of Phase 10S.33 lint progress.*