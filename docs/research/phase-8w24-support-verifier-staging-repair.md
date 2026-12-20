# Phase 8W.24 — Support verifier correction and staging configuration repair

**Completed (UTC):** 2026-12-15  
**Production release baseline:** `5bee84ed56f3c9046e948325a63b6cd17653fe57` (`5bee84e`)  
**Staging Supabase ref:** `jzlegcbotqfzevtczwhx`  
**Production Supabase ref (owner confirmation only):** `aehuszoadgqtbkxsliyy`  
**Runtime:** Node **v22.23.5** (nvm) for verification below  

**Boundaries honored:** No Production mutations, Vercel env changes, migrations, commits, pushes, or deploys. No credentials or secret values recorded below. Unrelated WIP preserved (`lib/founding-access.ts`, `lib/legal-acceptance-service.ts` still modified).

---

## 1. Work completed (continued from prior 8W.24 partial)

### A. Support verifier (`scripts/verify-public-beta-support.mjs`)

| Change | Purpose |
|--------|---------|
| Static checks target `sanitizePlatformErrorDetails` in `app/api/platform/errors/route.ts` and `lib/platform-error-reporting.ts` (`redactSupportText`, `BLOCKED_DETAIL_KEYS`) | Validates **real** redaction boundary |
| Runtime checks via `createTsJiti()` call `sanitizePlatformErrorDetails` / `sanitizePlatformErrorMessage` | Ensures blocked keys and secret patterns do not leak in JSON/message output |
| `normalizeSupabaseUrl()` trims trailing slashes only | Safe client URL normalization |
| `MDB_SUPPORT_VERIFY_STAGING=1` merges `.env.staging.local` after `.env.local` | Live staging only; OIDC-only `.env.local` unchanged |
| Production ref guard on live checks | **Refuses** live run when URL ref is `aehuszoadgqtbkxsliyy`; requires `jzlegcbotqfzevtczwhx` |

### B. Regression test (`lib/platform-error-reporting.redaction.test.mjs`)

- Asserts `authorization` / `access_token` keys become `[redacted]`, safe fields remain, nested `whsec_` / `sk_test_` patterns stripped from messages.
- Wired into `npm run verify:public-beta-support` before the main script (`package.json`).

### C. Staging URL repair (local only)

**Finding:** `NEXT_PUBLIC_SUPABASE_URL` in `.env.staging.local` was set to the **PostgREST** path (`…supabase.co/rest/v1/`), not the project API root. That caused Auth Admin **`Invalid path specified in request URL`** (8W.23), not a mere trailing-slash issue.

**Repair:** Value corrected to project root host only — ref **`jzlegcbotqfzevtczwhx`** unchanged, no `/rest/v1` segment.

| Check after repair | Result |
|--------------------|--------|
| Project ref | `jzlegcbotqfzevtczwhx` |
| Contains `/rest/v1` | **false** |
| Normalized hostname | Unchanged (`*.supabase.co`) |

---

## 2. Redaction security (static + runtime)

Verifier now aligns with `verify-public-beta-monitoring.mjs` on the **shared library** path. Sensitive categories covered in `lib/platform-error-reporting.ts`:

- Blocked detail keys: `authorization`, `access_token`, `refresh_token`, `password`, `secret`, `service_role`, Stripe/webhook fields, etc.
- String values passed through `redactSupportText` (Stripe/webhook/Bearer patterns).

**No security assertions removed or weakened.**

---

## 3. Verification results

### Static (no Supabase credentials in process env)

| Command | Exit |
|---------|------|
| `node lib/platform-error-reporting.redaction.test.mjs` | **0** |
| `NEXT_PUBLIC_SUPABASE_URL= SUPABASE_SERVICE_ROLE_KEY= NEXT_PUBLIC_SUPABASE_ANON_KEY= node scripts/verify-public-beta-support.mjs` | **0** (live **SKIP**) |
| Same env clearing + `node scripts/verify-public-beta-monitoring.mjs` | **0** (live **SKIP**) |
| `npm run verify:public-beta-support` (default env: OIDC-only `.env.local`) | **0** (live **SKIP**) |

All static support checks **PASS**, including platform error sanitization runtime assertions.

### Live staging only (`MDB_SUPPORT_VERIFY_STAGING=1`, Node v22.23.5)

| Command | Exit |
|---------|------|
| `MDB_SUPPORT_VERIFY_STAGING=1 node scripts/verify-public-beta-support.mjs` | **1** |

| Stage | Result |
|-------|--------|
| Staging ref guard | **Pass** (not Production) |
| Admin read `support_tickets.ticket_number` | **PASS** |
| Auth Admin create users (implicit) | **Success** (reached sign-in) |
| Temp user sign-in | **PASS** |
| User A create ticket (direct client insert) | **FAIL** — `permission denied for table support_tickets` |
| Cross-user ticket access | **PASS** (blocked) |
| Attachment upload/download RLS probes | **PASS** |
| Unauthenticated ticket insert | **PASS** (blocked) |
| `temp test data cleaned up` | **PASS** |

**Root cause of live FAIL:** Staging database **RLS/grants** for authenticated `support_tickets` insert (or migration/policies not fully aligned on staging), not verifier redaction or URL formatting. Service role can read the table; end-user insert via anon client is denied.

**Cleanup:** Script `finally` block ran (`temp test data cleaned up` **PASS**). Temporary Auth users are **deleted** via `admin.auth.admin.deleteUser`. No tickets were created (insert failed), so no ticket rows to delete. Ephemeral attachment paths under `…/undefined/verify.png` are **removed** in `finally` when `attachmentPath` was set.

**Outstanding cleanup:** **None expected** from this run (users removed; storage path removed in script). If staging still shows orphan `support-attachments` objects under `*/undefined/*`, owner may remove manually on **staging** only.

**Production:** Live verifier **not** run against Production (ref guard + staging-only env merge).

---

## 4. Production owner confirmation (separate from code)

Owner must confirm in **Vercel UI** (music-data-base → Production) that `NEXT_PUBLIC_SUPABASE_URL` belongs to project ref **`aehuszoadgqtbkxsliyy`**. Do **not** paste decrypted values into tickets. This phase did **not** retrieve decrypted Production secrets (8W.23 outstanding item remains an owner dashboard step).

---

## 5. Verdict

### **CONDITIONAL**

| Area | Status |
|------|--------|
| Verifier redaction alignment + regression test | **PASS** |
| Local staging URL repair (Auth Admin URL valid) | **PASS** |
| Static support + monitoring verifiers | **PASS** |
| Live staging support flow (full) | **FAIL** at **user ticket insert** (staging RLS/permissions) |
| Temp user deletion | **PASS** (cleanup step succeeded) |
| Production isolation | **PASS** (no Production live run) |

**Owner follow-up (staging only):** Apply or reconcile `202609131400_public_beta_support_tickets.sql` and RLS policies on staging so authenticated users can insert their own `support_tickets` (matching Production intent), then re-run `MDB_SUPPORT_VERIFY_STAGING=1 node scripts/verify-public-beta-support.mjs` on Node 22.

**Owner follow-up (Production):** Confirm Production Supabase URL ref in Vercel UI (§4).