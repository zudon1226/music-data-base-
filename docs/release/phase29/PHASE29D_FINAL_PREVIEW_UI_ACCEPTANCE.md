# Phase 29D — Final Preview UI Acceptance

**Date:** 2026-11-23  
**Branch:** `release/pwa-microsoft-store`  
**Git HEAD:** `f2ddaf3` (+ uncommitted 29D harness/CSS; not on `62gudnplq` build until push)  
**Latest Preview deployment:** `dpl_DZN8Vro19xZtXuYF4HQPonp8HaD5`  
**Latest Preview URL:** https://music-data-base-pwa-clean-git-baseline-recovered-62gudnplq.vercel.app  
**Preview Supabase:** `jzlegcbotqfzevtczwhx`  
**Production:** unchanged — **`ee675362803ccd0b0f3b42e21a8a90be02bc7812`** (Phase 28M); **no Production deploy**

Prior: [PHASE29C_PREVIEW_AND_CREATOR_ACCEPTANCE.md](./PHASE29C_PREVIEW_AND_CREATOR_ACCEPTANCE.md) · [PHASE29D_AUTHENTICATED_UI_MOBILE_ACCEPTANCE.md](./PHASE29D_AUTHENTICATED_UI_MOBILE_ACCEPTANCE.md)

---

## Final verdict: **CONDITIONAL** (founding creator onboarding)

**Preview** is **Ready** on staging Supabase with **guest upload 401**, **ringtone checkout locks**, and **six-route HTTP** health on `62gudnplq` (regression spot-check only; full 29C matrix not re-run). **Rendered UI on the Preview hostname** was **not** authenticated in IDE automation (**Vercel Deployment Protection → team SSO**; protection **preserved**). **Visual/interaction evidence** is from **staging-parity Playwright** @ `localhost:3010` (same nav code as `f2ddaf3` line) with **24 screenshots** — owner must **parity-sign** on `62gudnplq` after SSO. **Guest Home** mobile **page-level horizontal overflow** persists on `/` only. **Founding-creator upload E2E** not executed (staging Artist credential **file exists**; no owner-led browser session this run).

---

## 1. Browser access

| Method | Result |
|--------|--------|
| IDE browser → `62gudnplq` | **SSO wall** → `vercel.com/login?next=…sso-api…62gudnplq…` |
| Vercel CLI `vercel curl` | **Available** — used for auth/API regression; no bypass tokens logged |
| Playwright (cookies cleared) | **localhost:3010** staging dev only — **not** Preview CDN hostname |
| Team SSO session in automation | **Not available** without owner login |

**Protection:** not disabled; no bypass secrets exposed.

### Owner-operated Preview checklist (required for visual sign-off)

Use **incognito** after Vercel team SSO, or a signed-in team session that passes Deployment Protection.

1. Open https://music-data-base-pwa-clean-git-baseline-recovered-62gudnplq.vercel.app/ — **no** app login wall; six discovery labels visible.
2. For each destination — **Home, Music, Videos, Ringtones, Mixtapes, Podcasts** (`/podcast`):
   - Link visible in top/mobile guest nav; **active** styling matches page (`aria-current="page"`).
   - Click navigates; **direct URL** loads; **Back/Forward** return expected shell (no blank screen).
3. **Mobile widths** (DevTools): 390×844, 375×667, 412×915 — horizontal nav scrolls; no controls under player bar; labels readable.
4. **Desktop** 1440×900 — inline/sidebar guest nav; same six links.
5. **Ringtones** — marketplace/browse loads; **Beta** / browse-only copy; **no** paid checkout CTA.
6. Confirm **Library / Downloads** not in guest nav; signing in restores listener chrome (manual).
7. Capture 1 screenshot per destination at 390px + 1440px for release record.

---

## 2. Six-destination navigation UI (evidence)

**Evidence source:** `node scripts/verify-phase29d-ui-mobile-acceptance.mjs` → `docs/release/phase29/screenshots/phase29d-final/`  
**Environment:** staging-parity dev (`run-staging-dev.mjs`, `jzlegcbotqfzevtczwhx`). **Label as parity until owner completes §1 on `62gudnplq`.**

| Destination | Visible | Active state | Click | Direct URL | Back/Fwd | Login wall | Screen |
|-------------|---------|--------------|-------|------------|----------|------------|--------|
| Home `/` | **PASS** | **PASS** | n/a | **PASS** | **PASS** | **PASS** (guest) | **ISSUE** mobile overflow (§3) |
| Music `/music` | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** |
| Videos `/videos` | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** |
| Ringtones `/ringtones` | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** |
| Mixtapes `/mixtapes` | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** |
| Podcasts `/podcast` | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** |

**Preview hostname DOM:** **not captured** (SSO).

---

## 3. Mobile / desktop viewports

| Viewport | 6 links | Touch scroll nav | Active state | Page overflow | Player overlap |
|----------|---------|------------------|--------------|---------------|----------------|
| iPhone 390×844 | **PASS** | **PASS** | **PASS** | **FAIL** `/` only | **Not instrumented** |
| iPhone 375×667 | **PASS** | **PASS** | **PASS** | **FAIL** `/` only | **Not instrumented** |
| Android 412×915 | **PASS** | **PASS** | **PASS** | **FAIL** `/` only | **Not instrumented** |
| Desktop 1440×900 | **PASS** | inline layout | **PASS** | **PASS** | **Not instrumented** |

Screenshots (24): [`screenshots/phase29d-final/*.png`](./screenshots/phase29d-final/) — pattern `{viewport}-{section}-direct.png`.

Local CSS (uncommitted): duplicate guest nav hidden in sidebar/topbar below 720px; **Home overflow unresolved**.

---

## 4. Ringtone beta experience

| Check | Preview `62gudnplq` (API) | UI (Playwright local) |
|-------|---------------------------|------------------------|
| Marketplace browse (`GET /api/ringtones/marketplace` **200**) | **PASS** | Shell renders (`/ringtones`) |
| `publicBetaPaidPurchaseLocked: true` | **PASS** | **Beta** pill on nav link |
| `paidCheckoutAvailable: false` | **PASS** | No checkout exercised in UI |
| `paymentMode: safely-disabled` | **PASS** | — |
| Preview/playback in marketplace UI | — | **Not validated** (no media fixture clicked) |

---

## 5. Authentication regression

| Check | Result |
|-------|--------|
| Guest six-link public nav | **PASS** (Playwright, cookies cleared) |
| Library/Downloads absent from guest nav | **PASS** |
| Listener Library/Downloads when signed in | **Owner manual** |
| Artist/Producer Studio when signed in | **Owner manual** |
| `POST /api/upload-audio` `{}` on Preview | **401** (spot-check `62gudnplq`) |
| Upload auth before body validation (static) | **PASS** (`verify-upload-audio-save-metadata-auth-order.mjs`) |
| Guest access to Phase 28 E2E draft id via `GET /api/songs/{draft}` | **No song payload** (fixture absent or filtered; not in public catalog query) |

---

## 6. Creator acceptance preparation

### Existing infrastructure

| Asset | Status |
|-------|--------|
| Staging Artist credentials file | **Present** (`tmp-mixtape-approved-e2e/staging-artist-credentials.env`; keys loaded in harness **without logging values**) |
| Phase 28 E2E fixture IDs | `PHASE28_E2E_ARTIST_ID`, public/draft song IDs in `provision-phase28-staging-fixtures.mjs` |
| Preview acceptance script | `verify-phase28g-authenticated-preview.mjs` (Artist session + draft/play gates) |
| Mixtape staging E2E | `verify-mixtape-approved-staging-e2e.mjs` (+ Playwright) |

**This run:** **no** Artist Studio upload, **no** role changes, **no** synthetic/copyrighted audio.

### Owner-led founding-creator first upload (when ready)

1. Vercel SSO → Preview `62gudnplq`.
2. Sign in as **authorized Production or staging Artist** (owner-provided; not created here).
3. **Artist Studio** → upload **owner-approved original** → **Save draft**.
4. Verify **owner** can open draft; **guest** and unrelated user **cannot** (catalog + direct API).
5. **Publish** explicitly → confirm on **public discovery** (Music) and play once.
6. Confirm **creator dashboard** play/stat delta on staging.
7. Optional harness: `PHASE28G_PREVIEW_BASE_URL=https://music-data-base-pwa-clean-git-baseline-recovered-62gudnplq.vercel.app` + `verify-phase28g-authenticated-preview.mjs` (owner machine; never log tokens).

---

## 7. Production protection

| Check | Result |
|-------|--------|
| Production deploy in 29D | **Not run** |
| Runtime baseline | **`ee67536`** (per 29C/28M docs; live www **not** re-probed — local `fetch` to www failed in this environment) |
| Roll Call `plays: 1` | **Unchanged per 29C read-only probe** |
| Production DB / uploads / env | **No 29D mutations** |
| Monetization locks on Preview | **PASS** (ringtone marketplace fields above) |

---

## 8. Regression (minimal)

| Item | Result |
|------|--------|
| `verify-upload-audio-save-metadata-auth-order.mjs` | **PASS** |
| Guest upload **401** on `62gudnplq` | **PASS** |
| Full `verify-phase29c-public-navigation-preview.mjs` | **Skipped** (passed with `PREVIEW_USE_VERCEL_CURL=1` in prior 29D pass on same deployment class) |

---

## 9. Remaining requirements before **READY FOR FOUNDING CREATOR ONBOARDING**

1. Owner **§1 checklist** on **`62gudnplq`** with screenshots on Preview hostname.
2. Optional: fix guest **Home** mobile overflow; push + Preview redeploy.
3. Owner **Artist first-upload** workflow (§6) on Preview or approved Production window.
4. **No Production promote** until Preview UI + creator E2E signed.

---

## Verdict summary

| Label | Value |
|-------|--------|
| **READY FOR FOUNDING CREATOR ONBOARDING** | **No** — Preview DOM not owner-signed; creator upload not run |
| **CONDITIONAL** | **Yes** — API/auth/nav parity evidence strong; blockers are SSO UI sign-off + optional Home overflow + Artist E2E |
| **NO-GO** | **No** — no critical auth or lock regressions on Preview |