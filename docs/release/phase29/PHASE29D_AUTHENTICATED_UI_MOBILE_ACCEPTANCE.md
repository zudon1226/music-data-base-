# Phase 29D — Authenticated Preview UI and Mobile Acceptance

**Date:** 2026-11-23  
**Branch:** `release/pwa-microsoft-store`  
**HEAD (workspace):** `f2ddaf3` + scoped 29D harness (`run-staging-dev`, Playwright/UI probes)  
**Preview deployment (owner-specified):** `dpl_HLDS5mo64h2NGsqsWNP76Yayifyo`  
**Preview URL:** https://music-data-base-pwa-clean-git-baseline-recovered-87wa50fw8.vercel.app  
**Preview Supabase:** `jzlegcbotqfzevtczwhx`  
**Production:** unchanged — runtime baseline **`ee675362803ccd0b0f3b42e21a8a90be02bc7812`** (Phase 28M); **no Production deploy** in 29D

Prior: [PHASE29C_PREVIEW_AND_CREATOR_ACCEPTANCE.md](./PHASE29C_PREVIEW_AND_CREATOR_ACCEPTANCE.md)

---

## Verdict: **CONDITIONAL**

Six-destination **guest navigation UI** is **verified** on **staging-parity local dev** (`node scripts/run-staging-dev.mjs` → `http://localhost:3010`) with Playwright at four viewports, including click-through, history, active `aria-current`, ringtone **Beta** pill, and protected Library/Downloads **absent** from guest nav. **Preview hostname in a real browser** still requires **Vercel Deployment Protection SSO** (automation redirected to `vercel.com/login`; protection **not** disabled). **Preview interactive UI on `87wa50fw8` was not captured in-browser** — owner must complete SSO acceptance on the Preview URL. **Minor mobile regression:** document horizontal overflow on **guest Home (`/`) only** on three phone widths; other five destinations pass overflow checks. **Authenticated listener / Artist Studio** checks remain **BLOCKED** (no authorized session supplied).

**Production review:** **CONDITIONAL** — ship UI parity sign-off on Preview after SSO, optional Home overflow polish, and owner-led authenticated nav regression.

---

## 1. Browser authentication method

| Surface | Method | Result |
|---------|--------|--------|
| Preview HTML in IDE browser | Unsigned navigation to `87wa50fw8` | **SSO wall** → `https://vercel.com/login?next=…` (protection preserved) |
| Preview HTTP/API | `vercel curl` via `scripts/lib/vercel-preview-http.mjs` | **PASS** (authenticated CLI session; no bypass secrets logged) |
| Guest UI + screenshots | Playwright + cleared cookies on **localhost:3010** staging-parity dev | **PASS** (nav/interaction); **not** the Preview CDN hostname |
| Listener / Artist UI | — | **BLOCKED** — owner manual with existing accounts |

---

## 2. Deployment and commit

| Field | Value |
|-------|-------|
| Deployment ID | `dpl_HLDS5mo64h2NGsqsWNP76Yayifyo` |
| Status | **Ready** (Vercel inspect) |
| Target | `preview` only (`music-data-base-pwa-clean-git-baseline-recovered`) |
| Implementation lineage | `552b927` (29B nav) → `fd976c6` (i18n) → `f2ddaf3` (29C docs/probes); **87wa50fw8** build predates `f2ddaf3` but carries 29B nav stack |
| Staging Supabase | Confirmed via `verify-phase29d-preview-api.mjs` → `/api/songs` body references `jzlegcbotqfzevtczwhx` |

---

## 3. Six navigation results (guest)

**Environment:** Playwright on `localhost:3010` (staging Supabase + `preview-staging` browser identity). **All four viewports:** six links visible in horizontal (mobile) or primary (desktop) nav, correct `aria-current` per route, direct load, click navigation, back/forward.

| Destination | Direct load | Active state | Click nav | Notes |
|-------------|-------------|--------------|-----------|-------|
| Home `/` | **PASS** | **PASS** | (hub) | **FAIL** page `scrollWidth` overflow on mobile (see §4) |
| Music `/music` | **PASS** | **PASS** | **PASS** | Empty/discovery shell renders |
| Videos `/videos` | **PASS** | **PASS** | **PASS** | |
| Ringtones `/ringtones` | **PASS** | **PASS** | **PASS** | **Beta** pill on nav link |
| Mixtapes `/mixtapes` | **PASS** | **PASS** | **PASS** | |
| Podcasts `/podcast` | **PASS** | **PASS** | **PASS** | |

**Preview URL (HTTP only, not rendered DOM):** all six routes **200** + guest `POST /api/upload-audio` → **401** (`verify-phase29d-preview-api.mjs`).

---

## 4. Four viewport results

| Viewport | 6 links | H-scroll nav | Page overflow (6 routes) | Screenshots |
|----------|---------|--------------|---------------------------|-------------|
| iPhone 390×844 | **PASS** | Scroller OK (fits or scrolls) | **FAIL** on `/` only (`scrollWidth` 627 > 390) | `screenshots/phase29d/iphone-390-*-direct.png` |
| iPhone 375×667 | **PASS** | **PASS** | **FAIL** on `/` only (627 > 375) | `iphone-375-*` |
| Android 412×915 | **PASS** | **PASS** | **FAIL** on `/` only (627 > 412) | `android-412-*` |
| Desktop 1440×900 | **PASS** | Inline layout | **PASS** all routes | `desktop-1440-*` |

Screenshot root: [`screenshots/phase29d/`](./screenshots/phase29d/) (24 PNGs: 6 destinations × 4 viewports).

---

## 5. Guest vs authenticated behavior

| Check | Result |
|-------|--------|
| Signed-out guest sees 6-link public discovery nav | **PASS** (local Playwright) |
| Library / Downloads not in guest discovery nav | **PASS** (markers absent) |
| Ringtone beta messaging (`nav.betaBrowseOnly` pill + API lock) | **PASS** |
| Paid purchase / checkout on Preview API | **LOCKED** (`publicBetaPaidPurchaseLocked: true`, `paidCheckoutAvailable: false`) |
| Listener **My Library** / **Downloads** in full nav | **BLOCKED** — no listener session |
| Artist / Producer **Studio** / upload chrome | **BLOCKED** — no Artist session |
| Creator-only controls hidden from guest | **PASS** (by inspection: guest nav replaces sidebar nav; upload workspace not rendered for anonymous guest listener) |

---

## 6. Test results

### Static / contract

| Script | Result |
|--------|--------|
| `verify-guest-public-discovery-nav.mjs` | **PASS** |
| `verify-podcast-guest-navigation.mjs` | **PASS** |
| `verify-upload-audio-save-metadata-auth-order.mjs` | **PASS** |
| `verify-phase29c-public-navigation-preview.mjs` + `PREVIEW_USE_VERCEL_CURL=1` | **PASS** on `87wa50fw8` |
| `verify-phase29d-preview-api.mjs` (`vercel curl`) | **PASS** |
| `verify-phase29d-ui-mobile-acceptance.mjs` | **CONDITIONAL** — 3 mobile Home overflow failures; else **PASS** |
| `tsc --noEmit` | **PASS** |
| `npm run lint` | **Not completed** — ESLint OOM on full tree in this environment (unchanged from prior phases) |

### Harness fix (local staging dev)

`scripts/run-staging-dev.mjs` now sets `NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY=preview-staging` so guest pages load without `assertProductionBrowserIdentity` crash.

---

## 7. Production isolation

| Check | Result |
|-------|--------|
| Production promote / deploy | **Not run** |
| Preview project only | **PASS** |
| Production runtime | **Unchanged** @ `ee67536` (per Phase 28M / 29C probes) |
| Roll Call / Production DB | **No writes** in 29D |
| Monetization locks on Preview | **PASS** (API probe) |

---

## 8. Remaining blockers

1. **Owner Preview browser pass** — log in via Vercel SSO, confirm six-link UI on `87wa50fw8` matches staging-parity Playwright results (active state, mobile scroll, ringtone Beta copy).
2. **Guest Home mobile overflow** — `scrollWidth` ~627 on `/` only (hub/catalog chrome); scoped CSS hides duplicate sidebar/topbar guest nav on `<720px` but hub overflow persists — confirm on Preview after SSO.
3. **Authenticated listener / Artist** — manual Studio, Library, Downloads with authorized accounts (no credentials created in 29D).
4. **Optional:** wire `verify-phase29c-public-navigation-preview.mjs` to `vercel-preview-http` when `PREVIEW_USE_VERCEL_CURL=1` to avoid false FAIL behind protection.

---

## Evidence index

- Playwright log: `node scripts/verify-phase29d-ui-mobile-acceptance.mjs`
- Preview API: `node scripts/verify-phase29d-preview-api.mjs`
- SSO redirect observed: IDE browser snapshot on first navigation to Preview URL (Vercel Login)
- Screenshots: `./screenshots/phase29d/*.png`