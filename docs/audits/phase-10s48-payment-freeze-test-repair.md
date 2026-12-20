# Phase 10S.48 — Public beta payment-freeze test harness repair

**Branch:** `fix/phase-10r-private-media-delivery`  
**HEAD:** `0f788aaa0a3b175d6ce53926ef55d3a1082f0769`  
**Date:** 2026-12-17 (EST, UTC-05:00) · Node 22.23.5  
**Prior evidence:** [10S.47](./phase-10s47-reproducible-android-build.md) §6

**Result:** `lib/public-beta-payment-freeze.test.mjs` now **passes (exit 0)** with its own documented command, unchanged. The fix was restoring three missing test-loader files byte-for-byte from the upstream integration branch. No test assertion, production module, or existing harness was modified. No production defect was found.

---

## 1. Root cause

### 1.1 Missing loader

The test's documented command is:

```
node --import ./scripts/register-cleanup-protection-test.mjs lib/public-beta-payment-freeze.test.mjs
```

`scripts/register-cleanup-protection-test.mjs` **does not exist on this branch** (`ERR_MODULE_NOT_FOUND`).

| Commit | Content | Ancestor of HEAD? |
|--------|---------|-------------------|
| `1f25eef` (2026-10-26) "Fix test account cleanup founding protection" | Added `register-cleanup-protection-test.mjs` + `cleanup-protection-test-loader.mjs` | No |
| `594dd91` (2026-12-03) "integrate Wave 1 Supabase targeting and cleanup protection" | `register-cleanup-protection-test.mjs` → `register-ts-test-loader.mjs` → `ts-test-import-loader.mjs` | No — only on `origin/integration/wave1-supabase-cleanup-20261203` |
| `7ee0adb` "fix: close public beta admin and payment locks" | Added this test with the above `Run:` line | **Yes** |

So the test merged into this branch's history while the loader it names stayed on the unmerged integration branch. Four tests name it:

- `public-beta-payment-freeze`
- `public-beta-ringtone-owner-lock`
- `public-beta-ringtone-download-entitlement`
- `public-beta-subscription-visibility`

### 1.2 What the original loader does

`ts-test-import-loader.mjs` is a **pure resolver**. It maps `@/…` and extensionless relative imports (`./supabase-config`) to existing `.ts`/`.tsx`/`.mts`/`.js`/`.mjs` files. It has **no mocks**, and Node 22's built-in type stripping runs the real TypeScript.

Without it, plain `node` fails because `lib/request-auth.ts` imports `./supabase-config` without an extension.

### 1.3 Why the 10S.47 workaround failed (stub conflict)

The only other loader here, `scripts/beta-lock-route-harness-loader.mjs`, serves route-level harness tests (`public-beta-authenticated-lock-routes`, `billing/stripe-checkout-safety`). It **replaces** two modules with fakes:

- `lib/server-supabase.ts` → a fake client whose writes throw.
- `lib/request-auth.ts` (line 120) → a stub exporting only `ACCESS_TOKEN_BODY_KEYS`, `getRecordString`, `resolveStrictRequestUserId`, and `requireMatchingUserId`, all returning a fixed synthetic user.

That stub is correct for route tests, which need deterministic identity without Supabase. But it has no `getAccessTokenFromRequest` or `getRefreshTokenFromRequest`. The payment-freeze test checks those **real** functions, so it threw `TypeError: getAccessTokenFromRequest is not a function` at line 66.

### 1.4 What the token assertions protect (lines 59–72)

`/api/payouts` requests can carry `?access_token=…&refresh_token=…` in the URL. The test asserts:

1. The `Authorization: Bearer` and `x-supabase-refresh-token` headers take precedence.
2. Explicit body tokens are used when headers are absent.
3. **Query-string tokens are never read** (`""` when only the URL carries them), so bearer tokens are not taken from URLs, which can leak through logs and referrers.

Stubbing these functions would make the check meaningless, so using the beta-lock loader or adding more stubs was rejected.

---

## 2. Comparison with the passing lock tests

| Test | Loader | Code under test |
|------|--------|-----------------|
| `verify-public-beta-subscription-lock.mjs`, `verify-public-beta-ringtone-lock.mjs`, `verify-sponsor-foundation.mjs` | none (static source checks) | n/a |
| `public-beta-subscription-visibility`, `public-beta-ringtone-download-entitlement` | documented: cleanup loader (missing); passed with plain `node` because their imports resolve natively | real |
| `public-beta-ringtone-owner-lock` | documented: cleanup loader (missing); passed only under the beta-lock loader | beta-lock run uses stubbed auth/DB; cleanup run uses real modules |
| `public-beta-authenticated-lock-routes`, `billing/stripe-checkout-safety` | beta-lock loader (exists) | route handlers with stubbed auth/DB (intended) |
| **`public-beta-payment-freeze`** | documented: cleanup loader (missing) | **real** payout, sponsor, and request-auth modules |

The payment-freeze test is a **unit test of real modules**. It needs a resolver, not a route harness.

---

## 3. Correction (smallest change)

The three upstream files were restored **byte-identical** with `git show origin/integration/wave1-supabase-cleanup-20261203:scripts/<file> > scripts/<file>`. This writes the working tree only; the index was not touched.

| File | Bytes | Git blob (here = upstream tip = `594dd91`) |
|------|------:|------------------------------|
| `scripts/register-cleanup-protection-test.mjs` | 233 | `395dfbd1a88c…` |
| `scripts/register-ts-test-loader.mjs` | 170 | `642b30edd014…` |
| `scripts/ts-test-import-loader.mjs` | 1,244 | `7982686e444e…` |

Why this is the smallest faithful fix:

- **Test file unchanged:** all assertions and the `Run:` comment are kept, and that comment is now correct.
- No production module changed: `request-auth.ts`, `public-beta-payout-requests.ts`, `public-beta-sponsor-checkout.ts`, payment, subscription, entitlement, and auth.
- `beta-lock-route-harness-loader.mjs` is unchanged, so its route tests keep their intended stubs.
- No new stubs or mocks.
- Identical blobs mean a later merge of the integration branch adds the same content with no conflict.

Rejected alternatives:

- Adding real-looking token helpers to the beta-lock stub: duplicates production logic and could drift.
- Removing the `request-auth` stub from the beta-lock loader: breaks route tests that need fake identity.
- Editing the test's imports or assertions.

---

## 4. Evidence that the test really guards something

### 4.1 No network access

All test files ran under a guard (`--import data:…`) that makes `fetch` and `net.Socket.connect` throw `NETWORK_BLOCKED`. A self-check confirmed the guard blocks `fetch("https://example.com")`. No test reached the network: no Stripe, Supabase, or provider calls.

### 4.2 Mutation check (in memory only)

A temporary loader hook outside the repo (`<scratch>/`) rewrote module source **in memory** for one run each. Before/after SHA-256 checks confirmed the production files were unchanged.

| Mutation (simulated regression) | Exit | Caught at |
|---------------------------------|-----:|-----------|
| none (control) | 0 | — |
| Payout lock: unset env → **unlocked** | 1 | line 32 `payouts stay locked for undefined` |
| Sponsor: **owner bypass** while locked | 1 | line 49 |
| request-auth: **fall back to `?access_token=`** | 1 | line 71 |
| request-auth: body token overrides header | 0 | **not caught** (coverage gap, §6) |

---

## 5. Regression results

Node test files ran under the network guard (§4.1).

| Command | Exit | Result |
|---------|-----:|--------|
| `node --import ./scripts/register-cleanup-protection-test.mjs lib/public-beta-payment-freeze.test.mjs` | **0** | **passed** (was 1) |
| `node scripts/verify-public-beta-subscription-lock.mjs` | 0 | passed (7/7) |
| `node --import ./scripts/register-cleanup-protection-test.mjs lib/public-beta-subscription-visibility.test.mjs` | 0 | passed |
| `node scripts/verify-public-beta-ringtone-lock.mjs` | 0 | passed (20/20) |
| `node --import ./scripts/register-cleanup-protection-test.mjs lib/public-beta-ringtone-download-entitlement.test.mjs` | 0 | passed |
| `node --import ./scripts/register-cleanup-protection-test.mjs lib/public-beta-ringtone-owner-lock.test.mjs` | 0 | passed (documented loader, real modules) |
| `node --import ./scripts/register-beta-lock-route-harness.mjs lib/public-beta-ringtone-owner-lock.test.mjs` | 0 | passed |
| `node --import ./scripts/register-beta-lock-route-harness.mjs lib/public-beta-authenticated-lock-routes.test.mjs` | 0 | passed (payout/sponsor/checkout route locks) |
| `node --import ./scripts/register-beta-lock-route-harness.mjs lib/billing/stripe-checkout-safety.test.mjs` | 0 | passed |
| `node lib/billing/creator-access.test.mjs` | 0 | passed |
| `node lib/sponsor-payment-state.test.mjs` | 0 | passed |
| `node scripts/verify-sponsor-foundation.mjs` | 0 | passed |
| `npm run verify:android-release-pipeline` | 0 | both unit tests PASS; `ANDROID_RELEASE_PIPELINE_VERIFY_FAILS=0` |
| `npm run verify:capacitor-android` | 0 | 28/28 |
| `npx eslint` on the 3 restored loaders | 0 | clean |

**Not run:** `scripts/verify-connect-payout-foundation.mjs`. It sends HTTP probes to a running server (`MDB_VERIFY_BASE_URL`, default `http://localhost:3000`), so it is outside a static, no-network regression.

---

## 6. Findings (no production change made)

1. **No production defect found.** Payout and sponsor locks default to locked and reject the owner. Request-auth ignores query-string tokens and prefers headers.
2. **Coverage gap (test only):** no assertion sends a header token *and* a body token together, so header precedence isn't pinned. Suggested follow-up, not applied, to keep this phase minimal:
   `assert.equal(getAccessTokenFromRequest(request, "body-access"), "header-access");` and the refresh equivalent.
3. **Not wired into npm:** none of the four tests that use the cleanup loader runs from a `package.json` script, which is why the missing loader went unnoticed. Suggested follow-up: a `verify:public-beta-locks` script. Not applied because `package.json` is shared WIP.
4. **Branch drift:** `origin/integration/wave1-supabase-cleanup-20261203` holds more cleanup-protection work (including `lib/test-account-cleanup-protection.test.mjs`) that is not on this branch. Only the three loader files were restored.

---

## 7. Git impact

| Category | Before 10S.48 | After 10S.48 |
|----------|---------------|--------------|
| HEAD | `0f788aa…` | `0f788aa…` |
| Modified tracked | 28 (+581/−254) | 28 (+581/−254), unchanged |
| Untracked | 217 | 221 (+3 restored loaders, + this document) |
| Staged | 0 | 0 |

**Files added:**
- `scripts/register-cleanup-protection-test.mjs`
- `scripts/register-ts-test-loader.mjs`
- `scripts/ts-test-import-loader.mjs`
- `docs/audits/phase-10s48-payment-freeze-test-repair.md`

**Files modified:** none.

No stage, commit, push, merge, or deployment. No production database or Storage access, migrations, Stripe or provider calls, signing, or Play Console activity.

---

## 8. Release status

| Item | Status |
|------|--------|
| Payment-freeze test | **Repaired — PASS** |
| P0-1 – P0-4 | PASS |
| **P0-5** | **BLOCKED** — owner upload key, signed AAB, Play Console listing and Data Safety |

**Android public release remains ON HOLD.**
