# Phase 29F — Final Owner Acceptance and QA Harness Preservation

**Date:** 2026-11-30  
**Branch:** `release/pwa-microsoft-store`  
**Builds on:** Phase 29E (`88311ce` / `5d29455`)

| Baseline | Value |
|----------|--------|
| Fix commit | `88311ce` — guest Home mobile overflow |
| Docs commit | `5d29455` — Preview deployment record |
| Preview deployment | `dpl_ABQmE4DTE4md4Uwe1ueFGsaf4ABM` |
| Preview URL | https://music-data-base-pwa-clean-git-baseline-recovered-43ha1u3ht.vercel.app |
| Production **app** baseline (documented) | `ee675362803ccd0b0f3b42e21a8a90be02bc7812` |
| Preview Supabase | `jzlegcbotqfzevtczwhx` |

**Phase 29F scope:** preserve reusable acceptance harness, re-verify Preview HTTP/API, prepare **owner-operated** SSO visual and authenticated checks. **No Production deploy**, migrations, or monetization changes.

---

## Summary verdict: **CONDITIONAL**

| Area | Status |
|------|--------|
| Preview HTTP/API + staging ref + locks | **PASS** (CLI `vercel curl`, 2026-11-30) |
| Guest UI (Playwright, staging-local parity) | **PASS** (`localhost:3010`, post-29E CSS) |
| Preview rendered UI (CDN + SSO) | **BLOCKED** — owner manual checklist below |
| Authenticated Listener / Artist | **BLOCKED** — owner manual; no automation credentials |
| Production safety (29F actions) | **PASS** — no 29F Production deploy |
| Founding creator onboarding wave | **CONDITIONAL** — proceed only after owner SSO visual sign-off + authenticated acceptance |

---

## 1. QA harness preservation

### Harness inventory (reusable)

| File | Role | Safe to commit |
|------|------|----------------|
| `scripts/verify-phase29d-ui-mobile-acceptance.mjs` | Playwright — 6 guest routes, 4 viewports, overflow, nav, Beta pill, Library/Downloads absent | **Yes** — no secrets; default `localhost:3010` |
| `scripts/verify-phase29d-preview-api.mjs` | Preview HTTP via `vercel curl` | **Yes** — default 29E Preview URL; no tokens logged |
| `scripts/verify-phase29c-public-navigation-preview.mjs` | Extended HTTP smoke; optional `PREVIEW_USE_VERCEL_CURL=1` | **Yes** |
| `scripts/lib/vercel-preview-http.mjs` | Shared `vercel curl` helper (already on branch) | **Yes** |
| `scripts/verify-guest-public-discovery-nav.mjs` | Static contract for guest nav | **Yes** (already tracked) |
| `docs/release/phase29/PHASE29D_*.md` | Prior acceptance reports | **Yes** (reference only) |

**Uncommitted (intentional):**

| Item | Reason |
|------|--------|
| `docs/release/phase29/screenshots/phase29f/*.png` | Regenerable evidence; not required for harness re-run |
| `scripts/capture-phase29g-staging-screenshots.mjs` | Phase 29G scope, not 29D/F nav harness |
| Security audit `scripts/audit-*-db-secrets.mjs` | Incident tooling, unrelated to 29F QA |
| `tmp-mixtape-approved-e2e/staging-artist-credentials.env` | **Ignored credentials** — never read or committed |

**Production guardrails in harness:**

- Playwright defaults to **local staging-parity** (`run-staging-dev.mjs` → `.env.staging.local` with staging ref only).
- Preview API scripts target **`PREVIEW_BASE_URL`** (Preview hostname only).
- No script in this harness calls Production hosts (`aehuszoadgqtbkxsliyy`) or provisions data.

### npm scripts (committed)

```bash
npm run verify:phase29c-public-navigation-preview   # PREVIEW_BASE_URL=… [PREVIEW_USE_VERCEL_CURL=1]
npm run verify:phase29d-preview-api                 # optional PREVIEW_BASE_URL
npm run verify:phase29d-ui-mobile-acceptance        # optional PHASE29D_BASE_URL, PHASE29D_SCREENSHOT_DIR
```

### Local harness run (2026-11-30)

| Step | Result |
|------|--------|
| `node scripts/run-staging-dev.mjs` → `:3010` | **PASS** |
| `verify-phase29d-ui-mobile-acceptance.mjs` | **PASS** (all viewports; Home overflow **PASS** post-29E) |
| `verify-guest-public-discovery-nav.mjs` | **PASS** |
| Authenticated listener block | **BLOCKED** (by design — `PHASE29D_SKIP_AUTH` not used) |

Screenshots: `docs/release/phase29/screenshots/phase29f/` (local only, not in QA commit).

---

## 2. Preview deployment reconfirmation

**Method:** `npx vercel inspect dpl_ABQmE4DTE4md4Uwe1ueFGsaf4ABM` + `verify-phase29d-preview-api.mjs` / `verify-phase29c-public-navigation-preview.mjs` with `PREVIEW_USE_VERCEL_CURL=1`.

| Check | Status |
|-------|--------|
| Deployment **Ready** | **PASS** |
| Target **preview** (not Production) | **PASS** |
| `/`, `/music`, `/videos`, `/ringtones`, `/mixtapes`, `/podcast` → 200 | **PASS** |
| `/api/songs` body references staging `jzlegcbotqfzevtczwhx` | **PASS** |
| Guest `POST /api/upload-audio` → **401** | **PASS** |
| `publicBetaPaidPurchaseLocked: true` | **PASS** |
| `paidCheckoutAvailable: false` | **PASS** |
| Deployment Protection / team SSO | **PASS** (preserved; plain `fetch` to hostname blocked; `vercel curl` succeeds with CLI session — **not disabled**) |

**QA harness commit:** see §7 (`git log -1 --oneline --grep phase29f`).

---

## 3. Owner SSO visual checklist (required — not automated)

Complete **after** Vercel team SSO. Do **not** disable Deployment Protection or expose Preview publicly.

1. Open https://music-data-base-pwa-clean-git-baseline-recovered-43ha1u3ht.vercel.app/
2. **Desktop (1440×900):** Home loads; six guest destinations visible; **no** Library or Downloads in guest nav; Ringtones shows **Beta** label.
3. **Mobile (390×844, 375×667, 412×915):** Home **does not** scroll horizontally at page level; hub nav may scroll inside panel; text not clipped.
4. Visit each route: `/`, `/music`, `/videos`, `/ringtones`, `/mixtapes`, `/podcast` — HTTP 200, shell renders, **active** nav matches route.
5. Click through Music → Videos → Ringtones → Mixtapes → Podcasts → Back/Forward — no blank screens or broken controls.
6. Ringtones: browse/marketplace loads; **no** paid checkout CTA; beta messaging visible.
7. Optional: one screenshot per destination at 390px and 1440px for release record.

| Item | Status |
|------|--------|
| Owner SSO visual review on **43ha1u3ht** | **BLOCKED** (no SSO browser session in automation) |

---

## 4. Authenticated Listener and Artist acceptance (owner-operated)

**Rules:** use owner’s existing accounts only. Do **not** use `tmp-mixtape-approved-e2e/staging-artist-credentials.env`. Do **not** publish to Production.

### Listener (Preview or staging-local after SSO)

1. Sign in with owner Listener account.
2. Confirm **Library** and **Downloads** appear in authenticated nav (absent for guests).
3. Play a catalog item; confirm **Recently Played** updates where enabled.
4. Toggle **Favorites** on a visible item; confirm persistence after refresh.

| Item | Status |
|------|--------|
| Listener authenticated nav + library surfaces | **BLOCKED** |
| Recently Played / Favorites | **BLOCKED** |

### Artist (Preview / staging — owner-approved asset only)

1. Sign in with owner’s authorized **Artist** account (not mixtape E2E credential file).
2. Upload **one** owner-approved audio file as **draft** (private).
3. Confirm draft visible only to owner; **not** in public catalog.
4. **Publish** only via explicit owner action when ready.
5. After publish: confirm public catalog listing, playback, and qualified-play persistence on **Preview/staging** only.

| Item | Status |
|------|--------|
| Draft upload private | **BLOCKED** |
| Explicit publish + catalog visibility | **BLOCKED** |
| Playback + play persistence | **BLOCKED** |

---

## 5. Production safety (Phase 29F)

| Check | Status |
|-------|--------|
| Production deploy in 29F | **Not run** |
| Documented Production baseline commit | `ee67536` (unchanged by 29F work) |
| Production migrations / Roll Call / play count | **No changes** in 29F |
| Subscriptions, purchases, checkout, sponsorship, payouts | **Unchanged**; Preview locks re-verified |
| Harness Production mutation | **None** — staging/local + Preview API only |

---

## 6. Pass / blocked matrix

| # | Item | Result |
|---|------|--------|
| 1 | Preserve QA harness (committed, no secrets) | **PASS** |
| 2 | Preview Ready + 6 routes + API guards | **PASS** |
| 3 | Staging Supabase on Preview API | **PASS** |
| 4 | Beta purchase / checkout locks on Preview | **PASS** |
| 5 | Guest upload 401 | **PASS** |
| 6 | Deployment Protection enabled | **PASS** |
| 7 | Playwright guest UI (local staging parity) | **PASS** |
| 8 | Home mobile horizontal overflow (local) | **PASS** (29E fix) |
| 9 | Owner SSO visual on Preview CDN | **BLOCKED** |
| 10 | Listener authenticated acceptance | **BLOCKED** |
| 11 | Artist draft / publish acceptance | **BLOCKED** |
| 12 | Production deploy / data change in 29F | **PASS** (none performed) |

---

## 7. QA harness commit

Scoped commit includes: `verify-phase29d-*`, `verify-phase29c-public-navigation-preview.mjs` (vercel curl path), `package.json` scripts, and `PHASE29F_FINAL_OWNER_ACCEPTANCE.md` + frozen `PHASE29D_*` references.

**Commit message:** `test(phase29f): preserve preview UI acceptance harness and owner QA` (short SHA from `git rev-parse --short HEAD` on branch)

---

## 8. Recommendation — founding creator onboarding wave

**CONDITIONAL — do not start the wave until:**

1. Owner completes **§3** SSO visual checklist on **43ha1u3ht** (parity with local Playwright PASS).
2. Owner completes **§4** Listener and Artist steps on **Preview/staging** with evidence (screenshots or short screen recording).
3. No new defects from §3–4.

Until then, automated gates support **Preview API** and **guest UI parity** only; authenticated creator onboarding remains **owner-gated**.

---

## References

- [PHASE29E_HOME_MOBILE_OVERFLOW_FIX.md](./PHASE29E_HOME_MOBILE_OVERFLOW_FIX.md)
- [PHASE29D_AUTHENTICATED_UI_MOBILE_ACCEPTANCE.md](./PHASE29D_AUTHENTICATED_UI_MOBILE_ACCEPTANCE.md)
- [PHASE29D_FINAL_PREVIEW_UI_ACCEPTANCE.md](./PHASE29D_FINAL_PREVIEW_UI_ACCEPTANCE.md)