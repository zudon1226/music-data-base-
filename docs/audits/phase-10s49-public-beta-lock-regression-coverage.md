# Phase 10S.49 — Public beta lock regression coverage and test integration

**Branch:** `fix/phase-10r-private-media-delivery`  
**HEAD:** `0f788aaa0a3b175d6ce53926ef55d3a1082f0769`  
**Date:** 2026-12-17 (EST, UTC-05:00) · Node 22.23.5  
**Prior evidence:** [10S.48](./phase-10s48-payment-freeze-test-repair.md)

**Result:**
- The header-over-body token precedence gap from 10S.48 is closed with two assertions based on the real `lib/request-auth.ts` contract.
- The four public beta lock tests now run through one command, `npm run verify:public-beta-locks` (exit 0).
- No production code, loader, or existing assertion was changed.

---

## 1. Header-token precedence

### 1.1 Repository contract (`lib/request-auth.ts`, unchanged)

```43:57:lib/request-auth.ts
export function getAccessTokenFromRequest(request: Request, bodyAccessToken = "") {
    const headerToken = getBearerToken(request);
    if (headerToken) {
        return headerToken;
    }
    return String(bodyAccessToken || "").trim();
}

export function getRefreshTokenFromRequest(request: Request, bodyRefreshToken = "") {
    const headerToken = request.headers.get(SUPABASE_REFRESH_TOKEN_HEADER)?.trim() || "";
    if (headerToken) {
        return headerToken;
    }
    return String(bodyRefreshToken || "").trim();
}
```

`SUPABASE_REFRESH_TOKEN_HEADER = "x-supabase-refresh-token"` (`lib/session-token-limits.ts`).

The contract: the header wins when present, the explicit body value is only a fallback, and the URL is never read.

### 1.2 Assertions added (`lib/public-beta-payment-freeze.test.mjs`)

These reuse the test's existing `request`. Its URL carries `?access_token=query-access&refresh_token=query-refresh`, and its headers carry `Authorization: Bearer header-access` and `x-supabase-refresh-token: header-refresh`. That gives three competing sources: header, body, and query.

```diff
 assert.equal(getAccessTokenFromRequest(request), "header-access");
 assert.equal(getRefreshTokenFromRequest(request), "header-refresh");
+assert.equal(getAccessTokenFromRequest(request, "body-access"), "header-access", "header access token overrides body token");
+assert.equal(getRefreshTokenFromRequest(request, "body-refresh"), "header-refresh", "header refresh token overrides body token");
 const queryOnly = new Request(queryUrl);
```

Two lines were added; nothing was removed or changed.

### 1.3 Token assertion coverage after this phase

| Scenario | Expected (contract) | Lines |
|----------|---------------------|-------|
| Header + query, no body | header token | 66–67 (existing) |
| **Header + conflicting body + query** | **header token** | **68–69 (new)** |
| Body + query, no header | body token (query ignored) | 71–72 (existing) |
| Query only | `""` (query ignored) | 73–74 (existing) |

All payout lock (lines 30–45) and sponsor lock (lines 47–57) assertions are unchanged.

### 1.4 Mutation check (in memory; no file changed)

The 10S.48 hook (`<scratch>/`) rewrote module source in memory for one run each. SHA-256 of `request-auth.ts`, `public-beta-payout-requests.ts`, and `public-beta-sponsor-checkout.ts` matched before and after.

| Simulated regression | 10S.48 | 10S.49 |
|----------------------|--------|--------|
| none (control) | pass | pass (exit 0) |
| Payout lock unlocks when env unset | caught, line 32 | caught, line 32 |
| Sponsor owner bypass while locked | caught, line 49 | caught, line 49 |
| request-auth falls back to `?access_token=` | caught, line 71 | caught, line 73 |
| **request-auth lets body token override header** | **not caught** | **caught, line 68** |

---

## 2. Unified command: `verify:public-beta-locks`

### 2.1 Script (one line added to `package.json`, after `verify:public-beta-support`)

```json
"verify:public-beta-locks": "node --import ./scripts/register-cleanup-protection-test.mjs lib/public-beta-payment-freeze.test.mjs && node scripts/verify-public-beta-subscription-lock.mjs && node scripts/verify-public-beta-ringtone-lock.mjs && node --import ./scripts/register-cleanup-protection-test.mjs lib/public-beta-ringtone-owner-lock.test.mjs"
```

| Step | Test | Loader | Why |
|-----:|------|--------|-----|
| 1 | `lib/public-beta-payment-freeze.test.mjs` | `register-cleanup-protection-test.mjs` | Documented `Run:` loader; real modules |
| 2 | `scripts/verify-public-beta-subscription-lock.mjs` | none | Static source checks; existing convention |
| 3 | `scripts/verify-public-beta-ringtone-lock.mjs` | none | Static source checks; existing convention |
| 4 | `lib/public-beta-ringtone-owner-lock.test.mjs` | `register-cleanup-protection-test.mjs` | Documented `Run:` loader; real modules (also passes under the beta-lock loader, but that stubs auth and the DB client) |

- This follows the existing `node --import ./scripts/register-*.mjs lib/*.test.mjs` convention (e.g. `verify:producers-route-privilege`).
- No test logic is duplicated; the script only invokes the existing files.
- `&&` makes the first failure stop the chain. Checked: with the body-over-header mutation applied to all child processes through `NODE_OPTIONS`, the command exited **1** after step 1, and steps 2–4 did not run.
- None of the four files contains `fetch(`, `createClient`, `new Stripe`, or a base-URL probe.

### 2.2 `package.json` diff review

- Before this phase: 10 added / 2 removed lines vs HEAD (Android, support, private-media, and production-readonly scripts from earlier WIP).
- After: **11 added / 2 removed**. The only new line is `verify:public-beta-locks`; all earlier changes are kept.
- `require("./package.json")` parses cleanly.

---

## 3. Regression results

All Node processes ran with `NODE_OPTIONS="--import <scratch>"`, which makes `fetch` and `net.Socket.connect` throw `NETWORK_BLOCKED`. A self-test confirmed blocking. **0 network attempts** occurred.

| Command | Exit | Result |
|---------|-----:|--------|
| `npm run verify:public-beta-locks` | **0** | all 4 steps passed; 27 PASS / 0 FAIL static checks (7 subscription + 20 ringtone) |
| `node --import ./scripts/register-cleanup-protection-test.mjs lib/public-beta-subscription-visibility.test.mjs` | 0 | passed (no live checkout) |
| `node lib/billing/creator-access.test.mjs` (subscription/creator entitlement) | 0 | all assertions passed |
| `node --import ./scripts/register-cleanup-protection-test.mjs lib/public-beta-ringtone-download-entitlement.test.mjs` | 0 | passed |
| `node --import ./scripts/register-beta-lock-route-harness.mjs lib/public-beta-authenticated-lock-routes.test.mjs` | 0 | passed (payout, sponsor, checkout route locks; the logged `Subscriptions coming at full launch.` is the expected locked response) |
| `node --import ./scripts/register-beta-lock-route-harness.mjs lib/billing/stripe-checkout-safety.test.mjs` | 0 | passed |
| `node lib/sponsor-payment-state.test.mjs` | 0 | passed |
| `npm run verify:android-release-pipeline` | 0 | both unit tests PASS; `ANDROID_RELEASE_PIPELINE_VERIFY_FAILS=0` |
| `npm run verify:capacitor-android` | 0 | 28/28 |
| `npx eslint lib/public-beta-payment-freeze.test.mjs` | 0 | clean |

**Not run (by design):** `scripts/verify-connect-payout-foundation.mjs`, which sends HTTP probes to a running server. No test touched Stripe, Supabase Production, or paid providers.

---

## 4. Loader integrity

| File | Working tree blob | Upstream tip (`origin/integration/wave1-supabase-cleanup-20261203`) | `594dd91` |
|------|-------------------|-------------------------|-----------|
| `scripts/register-cleanup-protection-test.mjs` | `395dfbd1a88c21b195b2416ec886ea93d16c8438` | identical | identical |
| `scripts/register-ts-test-loader.mjs` | `642b30edd014655d2b9d3b103832e3356084d79c` | identical | identical |
| `scripts/ts-test-import-loader.mjs` | `7982686e444e37790f68c0259fa4261eb3d0e5d5` | identical | identical |

The cleanup loader is a pure resolver, so the real `lib/request-auth.ts` runs with no stub. `scripts/beta-lock-route-harness-loader.mjs` is unchanged.

---

## 5. Git impact

| Category | Before 10S.49 | After 10S.49 |
|----------|---------------|--------------|
| HEAD | `0f788aa…` | `0f788aa…` |
| Modified tracked | 28 (+581/−254) | **29** (+584/−254) |
| Untracked | 221 | 222 (+ this document) |
| Staged | 0 | 0 |

**Files changed in this phase:**
- `lib/public-beta-payment-freeze.test.mjs` — tracked (committed in `7ee0adb`), now modified: +2 assertion lines. This is why modified tracked went from 28 to 29.
- `package.json` — tracked, already modified WIP: +1 script line.
- `docs/audits/phase-10s49-public-beta-lock-regression-coverage.md` — new.

**Unchanged:** `lib/request-auth.ts`, the payout and sponsor lock modules, all payment, subscription, and entitlement code, the three restored loaders, and the beta-lock harness.

**Temporary files outside the repo:** `<scratch>/` and `<scratch>` (test scaffolding; safe to remove).

No stage, commit, push, merge, or deployment. No production database writes, migrations, or Storage changes. No signing or Play Console activity. No destructive cleanup.

---

## 6. Release status

| Item | Status |
|------|--------|
| Header-token precedence coverage | **Closed** |
| `verify:public-beta-locks` | **Added — PASS** |
| P0-1 – P0-4 | PASS |
| **P0-5** | **BLOCKED** — owner upload key, signed AAB, Play Console listing and Data Safety |

**Android public release remains ON HOLD.**
