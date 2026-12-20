# Phase 8W.73 — Live Production post-deployment verification

**Deployed RC:** `fe26aa86524f046c6eff4df9c8dc820e3e67d60a` (`fe26aa8`)  
**Deployment:** `dpl_75hoyCeVq8pZpookdRcwtfhcjshU`  
**Canonical URL:** https://www.digitalmusicdatabase.com  
**Deployment URL:** https://music-data-base-d2a87jdho-zudon1226-5137s-projects.vercel.app  
**Verified (UTC):** 2026-12-16  
**Method:** Read-only HTTP GET, isolated route harness tests, source review. **No** DB writes, migrations, checkout/payout initiation, or role mutation on Production.

---

## Overall verdict: **PASS WITH LIMITATIONS**

| Area | Result |
|------|--------|
| Identity endpoint + Production ref | **PASS** |
| Canonical alias parity | **PASS** |
| Save-account-role (code + harness) | **PASS** |
| Beta / payment locks (live runtime) | **LIMITATION** — code baseline unchanged; Production env lock **values** not decrypted-verified this phase |

---

## 1. Live identity endpoint

**Request:** `GET https://www.digitalmusicdatabase.com/api/launch/supabase-server-identity`

| Check | Result |
|-------|--------|
| HTTP status | **200** |
| Secrets in body | **None** (sanitized JSON only) |

**Recorded response (exact):**

```json
{"ok":true,"serverProjectRef":"aehuszoadgqtbkxsliyy","mode":"production","deploymentTier":"production"}
```

| Field | Expected | Actual |
|-------|----------|--------|
| `serverProjectRef` | `aehuszoadgqtbkxsliyy` | `aehuszoadgqtbkxsliyy` |
| `mode` | Production configuration | `production` |
| `deploymentTier` | Production tier | `production` |

**Production Supabase ref:** **Confirmed** on live Production web.

---

## 2. Canonical alias parity

| URL | HTTP | ETag |
|-----|------|------|
| `https://www.digitalmusicdatabase.com/` | 200 | `W/"303a3ca9510607706708bc60a80b2eab"` |
| `https://music-data-base-d2a87jdho-zudon1226-5137s-projects.vercel.app/` | 200 | `W/"303a3ca9510607706708bc60a80b2eab"` |

| Check | Result |
|-------|--------|
| ETag match | **Yes** |
| `_next/static/chunks/*` set (normalized) | **Identical** (54 chunk references each; full sorted lists match) |

**Conclusion:** `www` and the `fe26aa8` deployment host serve the **same release artifact** (not status-only parity).

**Note:** Prior Production (`5bee84e`) used ETag `793ec87e…`; current ETag change is consistent with a **new** build @ `fe26aa8`.

---

## 3. Save-account-role protection (no live Production mutation)

### Deployed behavior (`fe26aa8`)

- Route: `POST /api/producers` with `action: "save-account-role"`.
- Flow: session / `requireMatchingUserId` → **`authorizeSaveAccountRoleChange`** → writes only if `authorization.ok`.

**`authorizeSaveAccountRoleChange`** (`lib/producers-save-account-role-authorize.ts`):

- **Founding members:** non–platform-owner users with a `founding_members` row → **403** with fixed message; **no writes** in gate.
- **Platform owner:** via `isPlatformOwnerEmail`; may resolve to `admin` account type when allowed.
- **Self-service:** `canSelfServiceChangeAccountType` must pass or **403/4xx** denial.
- Gate performs **no** profile / `user_roles` writes (documented contract).

**Route** (`app/api/producers/route.ts`): privileged `profiles` / `user_roles` upserts occur **only after** `authorization.ok` (lines 163–166).

### Automated harness (local, isolated — no Production network)

```text
npm run verify:producers-route-privilege  →  producers-route-privilege.test.mjs PASS
```

**Covered scenarios** (`lib/producers-route-privilege.test.mjs`):

| Scenario | Expected | Harness |
|----------|----------|---------|
| Listener → `admin` / `artist` / `producer` | **403**, zero privileged writes | PASS |
| Missing / mismatched auth | **401/403**, zero privileged writes | PASS |
| Listener self `listener` save | **200**, profile upsert without promotion | PASS |
| Founding listener → `artist`/`producer` | **403**, founding message, zero privileged writes | PASS |
| Platform owner save | **200**, authorized `admin` profile + `user_roles` admin upsert | PASS |

### Live Production mutation probe

**Not executed** (requires separate authorization + disposable account per phase boundary).

### DB layer

Production privilege enforcement for client JWT paths documented in **8W.70** (catalog evidence); not re-tested this phase.

---

## 4. Beta and payment locks

### Committed code @ deployed SHA

`git diff fe26aa8 -- lib/public-beta*.ts` (vs current tree for those paths): **no difference** in public-beta modules tied to this checkout.

Lock modules (unchanged in RC):

- `lib/public-beta-subscription-checkout.ts` — `NEXT_PUBLIC_PUBLIC_BETA_PAID_SUBSCRIPTION_CHECKOUT_LOCKED` (unset → **locked** by default).
- `lib/public-beta-sponsor-checkout.ts`, sales/ringtone checkout locks.
- `lib/public-beta-payout-requests.ts` — `PAYOUT_REQUESTS_LOCKED` when locked.

`lib/public-beta-authenticated-lock-routes.test.mjs` (at `fe26aa8`) asserts payout POST returns `{ status: 403, code: "PAYOUT_REQUESTS_LOCKED" }` when lock env is active in harness.

### Live Production runtime

| Check | Status | Notes |
|-------|--------|--------|
| Paid subscription checkout locked on Production | **NOT_VERIFIED** (live) | No checkout POST; env values not read this phase |
| Paid purchases locked | **NOT_VERIFIED** (live) | Same |
| Stripe Connect / payout restrictions | **NOT_VERIFIED** (live) | Same |
| RC changed lock logic | **PASS** (negative) | No public-beta diff in RC |
| Prior audit env **names** on Vercel Production (8W.23) | **PASS** (stale names) | Ringtone, subscription, sponsor, founding lock vars listed; payout var not in 8W.23 excerpt — **owner spot-check** if required |

**Interpretation:** No evidence of accidental **code** unlock in `fe26aa8`. **Runtime** lock state on Production still depends on Vercel env (assumed unchanged since 8W.23 naming review).

---

## 5. Failures / unavailable checks

| Item | Status |
|------|--------|
| Identity / alias / harness | **No failures** |
| Live checkout/connect/payout probe | **Skipped** (by design) |
| Production env lock value decryption | **Unavailable** this phase |
| `public-beta-*` full test suite in clean archive | **Not run** (module resolution / WIP tree constraints); producers harness **did** run |

---

## 6. Release record

| Item | Value |
|------|--------|
| Push / deploy | 8W.72 — `fe26aa8` on `origin/main`, `dpl_75hoyCeVq8pZpookdRcwtfhcjshU` |
| DB parity | 8W.70 — `PRODUCTION_PRIVILEGE_PARITY_CONFIRMED` |
| Post-deploy web | This document |

### Optional follow-ups (not blockers for this PASS WITH LIMITATIONS)

1. Owner dashboard confirm Production beta lock env vars still **truthy/locked** (names only; no ticket paste).
2. Authorized disposable-account live deny probe for `save-account-role` on Production (optional).
3. Re-run `lib/public-beta-authenticated-lock-routes.test.mjs` from clean `fe26aa8` tree in CI or archive when convenient.

---

## 7. Safety

No database mutations, migrations, commits, pushes, deployments, or credential changes in 8W.73. Unrelated working-tree changes preserved.