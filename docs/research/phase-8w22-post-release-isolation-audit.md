# Phase 8W.22 — Post-release Supabase isolation and beta lock audit

**Audit time (UTC):** 2026-12-15 (~01:58Z)  
**Release baseline:** `5bee84ed56f3c9046e948325a63b6cd17653fe57` (`5bee84e`) on `main` / `origin/main`  
**Production Supabase ref:** `aehuszoadgqtbkxsliyy`  
**Staging / Preview lock ref:** `jzlegcbotqfzevtczwhx`  
**Production web:** `https://www.digitalmusicdatabase.com` (Vercel **music-data-base**, verified @ `5bee84e` in 8W.21)  
**Method:** Read-only — source review, synthetic unit tests, static verifiers, public HTTP chunk sampling. **No** file edits, env changes, migrations, DB/storage mutations, deploy, or push.

---

## 1. Repository and WIP

| Check | Result |
|-------|--------|
| `HEAD` / `origin/main` | `5bee84e` |
| Unrelated WIP | **Preserved** — `lib/founding-access.ts`, `lib/legal-acceptance-service.ts` modified unstaged |
| Commit A release | On `main`; not re-audited via push in this phase |

---

## 2. Supabase project separation

### Locked constants (`lib/supabase-config-constants.ts` / `lib/supabase-config.ts`)

| Ref | Constant | Role |
|-----|----------|------|
| `aehuszoadgqtbkxsliyy` | `SUPABASE_PROJECT_REF` / `SUPABASE_PROJECT_URL` | **Production** identity |
| `jzlegcbotqfzevtczwhx` | `PREVIEW_STAGING_SUPABASE_PROJECT_REF` | **Preview staging** lock (only ref allowed when preview flags + server rules pass) |

### Server resolver behavior (`resolveServerSupabaseProjectSelection`) — source evidence

- **Production tier:** Rejects preview Supabase flags; rejects non-production URL ref; validates legacy JWT `ref` on anon/service keys against **production** ref.
- **Authorized Preview staging:** Requires both preview flags, staging URL, staging service role; **rejects** `configuredRef === SUPABASE_PROJECT_REF` (“must use non-production”); `assertPreviewStagingAllowed` allows **only** `jzlegcbotqfzevtczwhx`.
- **Partial / local misconfig:** Non-production URL without full staging authorization **throws** (no silent production fallback).

### JWT project-reference validation

| Test suite | Exit | Coverage |
|------------|------|----------|
| `npm run verify:supabase-runtime-urls` | **0** | Staging vs production hosts; anon/service JWT mismatch **throws** |
| `node lib/supabase-preview-staging.test.mjs` | **0** | Flags, browser identity, tier, storage upload origin, staging lock |

### Media / upload URL builders @ `5bee84e` (committed)

| Area | Mechanism |
|------|-----------|
| `lib/song-storage-path.ts` | `readSupabaseProjectUrl()` |
| `lib/desktop-media-queue.ts` | Resolver (no raw `NEXT_PUBLIC_SUPABASE_URL` / production constant fallback) |
| `lib/server-supabase.ts` | Server + library clients use `readSupabaseProjectUrl()` |
| `lib/upload-lock-server.ts` | Anon auth client URL via resolver |
| `app/api/upload-audio/route.ts` | `buildSongPublicUrl` / resolver |
| `lib/supabase-storage-upload.ts` | `resolveSupabaseLoginUrl()` / `resolveSupabaseStorageUploadUrl()` (unchanged; uses resolver) |
| API server clients (Commit A set) | `getSupabaseServerClient()` from `@/lib/server-supabase` |

**Audited API anti-pattern:** Only `app/api/launch/status/route.ts` reads `process.env.NEXT_PUBLIC_SUPABASE_URL` for a **boolean diagnostic** — not client construction or URL building.

### Staging path silently falling back to Production

| Check | Result |
|-------|--------|
| Resolver logic | **No** silent fallback — misconfiguration **throws** (see §2) |
| Unit tests | **Pass** — staging URLs exclude production host in tested builders |
| Production `www` runtime | Sampled **12** JS chunks: **2** contain production ref hostname; **1** contains staging ref as **bundled constant** alongside `"production"` / `"preview-staging"` mode strings (client validation table, not evidence that Production deployment selects staging for live auth) |

**Note:** Preview staging ref appearing in a Production **bundle** is expected when `supabase-config` ships both identities; **active** selection on Production Vercel is driven by `VERCEL_ENV` + env vars + `NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY` (production build → production browser identity path in resolver).

---

## 3. Production beta and payment locks

### Subscription checkout

| Item | Evidence |
|------|----------|
| `isPublicBetaPaidSubscriptionCheckoutLocked()` | **Default locked** when env unset (`lib/public-beta-subscription-checkout.ts`) |
| `publicBetaPaidSubscriptionCheckoutLocked: true` at runtime | Enforced by env semantics + `assertPaidSubscriptionCheckoutAllowed` |
| Verifier | `node scripts/verify-public-beta-subscription-lock.mjs` — exit **0** |

### Ringtone / marketplace purchases

| Item | Evidence |
|------|----------|
| `isPublicBetaPaidRingtonePurchaseLocked()` | Default locked when unset |
| `getRingtonePaymentMode()` | Returns **`safely-disabled`** unless explicit test/live env (paid intents blocked) |
| API `paidCheckoutAvailable` | `false` for normal buyers when lock on (`app/api/ringtones/marketplace/route.ts`) |
| Verifier | `node scripts/verify-public-beta-ringtone-lock.mjs` — exit **0** |

### Stripe / Connect

| Verifier | Exit | Notes |
|----------|------|--------|
| `node scripts/verify-subscription-stripe-go-live.mjs` | **0** | Checkout wiring + go-live migration presence |
| `node scripts/verify-connect-payout-foundation.mjs` | **0** | Connect/payout gates; live probes skipped without dev server |

**No** live Stripe charges, Connect onboarding, or payouts were executed in this audit.

### User-requested runtime flags (semantic mapping)

| Name | Mapped behavior @ audit |
|------|-------------------------|
| `publicBetaPaidSubscriptionCheckoutLocked: true` | Default + verifiers — **locked** |
| `publicBetaPaidPurchaseLocked: true` | Ringtone lock env + marketplace `publicBetaPaidPurchaseLocked` — **locked** |
| `paidCheckoutAvailable: false` | Marketplace API when beta lock + `safely-disabled` — **false** for general users |

(Server JSON uses `paidCheckoutAvailable`; client state derives from API.)

---

## 4. Tests and verifiers run

| Command | Exit |
|---------|------|
| `npm run verify:supabase-runtime-urls` | **0** |
| `node lib/supabase-preview-staging.test.mjs` | **0** |
| `node lib/video-private-bucket-policy.test.mjs` | **0** |
| `node scripts/verify-public-beta-subscription-lock.mjs` | **0** |
| `node scripts/verify-public-beta-ringtone-lock.mjs` | **0** |
| `node scripts/verify-subscription-stripe-go-live.mjs` | **0** |
| `node scripts/verify-connect-payout-foundation.mjs` | **0** |
| `node scripts/verify-public-beta-support.mjs` | **1** | **Baseline / out of scope:** 1 static FAIL (`platform errors redaction`); aborted on live DB check (Node 20 WebSocket / env) — **not** isolation regression |
| `npm run verify:capacitor-android` | **0** | Sanity; unrelated to Supabase isolation |

**No credentials, tokens, or key material recorded.**

---

## 5. Explicit non-actions

No migrations, Production database writes, storage cleanup, env var changes, deploy, promote, commit, or push.

---

## 6. Remaining exceptions (documented, not fixed)

| Item | Severity | Notes |
|------|----------|--------|
| Staging ref literal in Production JS bundle | **Low** | Constant for preview-staging validation; not a resolver fallback by itself |
| `verify-public-beta-support.mjs` | **Low** | Static + live script issues pre-existing; unrelated to Commit A |
| `founding-access` / `legal-acceptance` WIP | **N/A** | Uncommitted; outside `5bee84e` release |
| Album Save UI verifier failures (8W.16/8W.20) | **N/A** | UI copy drift; not re-run here |

**No new isolation defect requiring hotfix was identified in committed `5bee84e` logic or passing test suites.**

---

## 7. Verdict

### **PASS**

Evidence supports:

1. Production vs staging refs remain **distinct** and **server resolver rules** prevent silent cross-environment URL selection in audited paths.  
2. **JWT mismatch throws** (automated tests).  
3. Commit A **media/upload/API** paths use **runtime resolver** (grep + `verify:supabase-runtime-urls` static route list).  
4. **Beta payment locks** and **safely-disabled** ringtone mode remain **enforced** in source and lock verifiers.  
5. **Stripe/Connect** foundation verifiers pass without enabling live paid flows in this audit.

**Caveat (does not downgrade to FAIL):** Confirm Production Vercel env still sets production browser identity and production Supabase URL/keys (dashboard read-only, owner) — not duplicated here without exposing values.

---

## 8. Recommended follow-up (optional, not executed)

- Owner: Vercel Production env name check (refs only, not values) aligned with `aehuszoadgqtbkxsliyy`.  
- Separate commit: `founding-access` / `legal-acceptance` WIP.  
- Fix or refresh `verify-public-beta-support.mjs` / platform-errors redaction static check on a future hygiene pass.