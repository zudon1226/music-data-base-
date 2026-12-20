# Phase 10N.1 — Production `platform_errors` verification runbook

**Prepared (UTC):** 2026-12-16T23:35:00Z (**10N.4** identity pre-mutation gate @ 2026-12-17)  
**Extends:** [phase-10n-platform-errors-api-access-verification.md](./phase-10n-platform-errors-api-access-verification.md) §5  
**Production URL:** `https://www.digitalmusicdatabase.com`  
**Production Supabase project ref:** `aehuszoadgqtbkxsliyy`  
**Executor:** Owner only — **this document does not constitute execution.**

**Boundary:** Preparation only. **No** tests run, **no** Production rows created, **no** policy/grant/history/deploy changes in 10N.1.

**Android / Google Play:** **on hold**.

---

## 1. Purpose

Provide a **verification-only** procedure so the owner can confirm Production `POST`/`GET /api/platform/errors` behavior (auth, isolation, admin global, redaction) using **disposable** accounts, without touching real customer data.

---

## 2. Harness: `scripts/verify-public-beta-monitoring.mjs`

### 2.1 What it does

| Phase | Behavior |
|-------|----------|
| **Static (default)** | Source assertions + **redacted preflight JSON** — **no Supabase mutations** unless live gate passes. |
| **Live (opt-in)** | `VERIFY_MONITORING_LIVE=1` + gate clear → **`GET /api/launch/supabase-server-identity` must PASS** before any user/row mutation → probe users + profiles → platform_errors HTTP → per-step cleanup (`platform_errors`, `profiles`, auth user). |

### 2.2 Environment variables (exact)

| Variable | Source | Role |
|----------|--------|------|
| `NEXT_PUBLIC_SUPABASE_URL` | `.env.local` or shell | Must be `https://aehuszoadgqtbkxsliyy.supabase.co` for Production DB |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `.env.local` or shell | Anon key for **that** project only |
| `SUPABASE_SERVICE_ROLE_KEY` | `.env.local` or shell | Service role for **that** project — **temp user lifecycle + cleanup only** |
| `VERIFY_BASE_URL` | Shell / `.env.local` | **Required** for Production live mutations (not `NEXT_PUBLIC_SITE_URL` alone) |
| `VERIFY_MONITORING_LIVE` | Shell | **`1` / `true` / `yes`** — explicit opt-in for any Supabase/user mutations |
| `VERIFY_MONITORING_PRODUCTION_OK` | Shell | **`1`** required when Supabase ref is **`aehuszoadgqtbkxsliyy`** |
| `NEXT_PUBLIC_SITE_URL` | Fallback for **diagnostics / non-Production** local HTTP only | Split-brain vs `VERIFY_BASE_URL` → gate **FAIL** |
| (implicit) `process.env` | Merged first, then **`.env.local` overwrites** | See [10N.2](./phase-10n2-production-verification-preflight-review.md) |

**Preflight module:** `lib/verify-public-beta-monitoring-safety.ts` (project ref, split-brain, redacted diagnostics).

**Not read by this script:** `VERIFY_OWNER_ACCESS_TOKEN`, database passwords, Stripe keys. Keys are never printed — only `[redacted len=N]`.

### 2.3 Operations that touch data (live block only)

| Operation | Table / API | When |
|-----------|-------------|------|
| `auth.admin.createUser` | `auth.users` | Start of live block (2 users) |
| `profiles` upsert | `profiles` | After create (`listener` + `artist`); **errors not checked** — should use `id` = auth uuid (schema PK); failures are non-fatal for HTTP tests |
| `POST /api/platform/errors` | `platform_errors` via app API | App reachable (else live HTTP checks **FAIL** — no direct insert) |
| `platform_errors` delete by `id` | `platform_errors` | `finally` (errors reported per step) |
| `platform_errors` delete by `user_id` | `platform_errors` | `finally` |
| `auth.admin.deleteUser` | `auth.users` + cascades | `finally` |

**No** UPDATE to existing rows except `profiles` upsert for **new** user ids. **No** migration repair, policies, or grants.

### 2.4 What the script verifies live (when app reachable)

| Check | Maps to 10N §5 |
|-------|----------------|
| `authenticated user error POST accepted (T2)` | HTTP acceptance (distinct from `T2 persisted platform_errors row`) |
| `T2 persisted platform_errors row` | Row proof (skipped on `setupRequired`) |
| `userId` in body ignored (DB row owner = listener) | T3 |
| Unauthenticated POST → 401 | T1 |
| Non-admin `scope=global` → 403 (listener + artist) | T7 |
| `T5 own error GET HTTP 200` + `T5 own error GET includes probe row` | Separate lines when table present |
| Redaction in stored row after POST | T9 |
| **Not automated:** unauthenticated GET (T4), cross-user `?userId=` (T6), owner global GET (T8), PostgREST anon (T10) | See §4 manual |

### 2.5 Staging mis-target prevention (mandatory preflight)

Run **before** any live harness:

```bash
# 1) Confirm Supabase URL host matches Production ref
grep NEXT_PUBLIC_SUPABASE_URL .env.local
# Expected: https://aehuszoadgqtbkxsliyy.supabase.co

# 2) Confirm deployed app identity (read-only HTTP)
curl -sS "https://www.digitalmusicdatabase.com/api/launch/supabase-server-identity"
# Expect: "serverProjectRef":"aehuszoadgqtbkxsliyy" (route: app/api/launch/supabase-server-identity/route.ts)

# 3) Static preflight (safe — no mutations)
node scripts/verify-public-beta-monitoring.mjs

# 4) Production live opt-in (owner only, after 1–2)
export VERIFY_BASE_URL="https://www.digitalmusicdatabase.com"
export VERIFY_MONITORING_LIVE=1
export VERIFY_MONITORING_PRODUCTION_OK=1
node scripts/verify-public-beta-monitoring.mjs
```

**Default:** Step 3 alone performs **static + redacted gate** only. Steps 4 **required** for any probe users/rows.

**Unit tests (no I/O):** `node lib/verify-public-beta-monitoring-safety.test.mjs`

**Do not** use staging project `jzlegcbotqfzevtczwhx` or Preview URLs when this runbook targets Production acceptance.

**Do not** paste service-role or anon keys into audit docs or chat logs.

---

## 3. Required disposable accounts

The **script creates its own** disposable users (`*@probe.local` emails). **Do not** use production customer emails or the owner’s primary login for harness POST tests.

| Persona | Who | Use |
|---------|-----|-----|
| **Listener A** | Auto-created `mdb-mon-listener-<timestamp>@probe.local` | POST spoof test, non-admin GET |
| **Artist B** | Auto-created `mdb-mon-artist-<timestamp>@probe.local` | Second non-admin session (global 403) |
| **Admin (global GET)** | **Manual session** — platform owner email (`isPlatformOwnerUserId`) **or** any user with `isAdminUserId` true | T8 `scope=global` → **200** — harness does not mint this session |
| **Optional disposable admin** | Only if owner refuses to use owner token: create a third `@probe.local` user and add a **temporary** `user_roles` admin row | Requires explicit **revoke + delete** after T8; not automated by harness |

**Non-admin** = listener/artist probe users (no platform owner email, no admin role).

**Do not** treat the owner’s primary Production login as “disposable” for POST tests; use it only for **read-only** T8 if comfortable, or create a dedicated low-privilege admin probe user as above.

**Safeguard:** Never set `body.userId` to a **real** user UUID except the intentional spoof test (script uses **Artist B’s** id while signed in as **Listener A** — both disposable).

---

## 4. Owner execution steps (verification only)

### 4.1 Automated harness (primary)

```bash
cd /path/to/music-data-base-repo
# Preflight §2.5 complete
export VERIFY_BASE_URL="https://www.digitalmusicdatabase.com"
export VERIFY_MONITORING_LIVE=1
export VERIFY_MONITORING_PRODUCTION_OK=1
node scripts/verify-public-beta-monitoring.mjs | tee tmp/phase-10n1-monitoring-$(date -u +%Y%m%dT%H%M%SZ).log
```

**Success criteria (Production with `platform_errors` present):** Exit code **0**; **`server identity pre-mutation gate` PASS**; **`probe setup ready` PASS**; **`T2 persisted…` / `T5…`** as applicable; all **`CLEANUP_OK`** (any **`CLEANUP_FAIL`** → §5 orphan SQL). **`CLEANUP_FAIL`** or failed identity ⇒ exit **1** even if some tests passed.

**Evidence to retain:** Redacted log file (no keys); note date/UTC; deployed app SHA from Vercel if available.

### 4.2 Manual supplements (script gaps)

Use **disposable** sessions only. Replace `$TOKEN_A` / `$TOKEN_OWNER` with short-lived bearer tokens from owner-controlled test sign-in.

| ID | Test | Command / action | Expected |
|----|------|------------------|----------|
| **T4** | Unauthenticated GET | `curl -sS -o /dev/null -w "%{http_code}" "$VERIFY_BASE_URL/api/platform/errors?scope=mine"` (no `Authorization`) | **401** |
| **T6** | Cross-user GET | `curl -sS -w "\n%{http_code}" -H "Authorization: Bearer $TOKEN_A" "$VERIFY_BASE_URL/api/platform/errors?scope=mine&userId=$USER_B_UUID"` | **403**, empty/minimal `errors` |
| **T8** | Admin global GET | `curl -sS -w "\n%{http_code}" -H "Authorization: Bearer $TOKEN_OWNER" "$VERIFY_BASE_URL/api/platform/errors?scope=global"` | **200**, JSON `errors` array (may include probe rows only if harness ran moments earlier) |
| **T10** | PostgREST anon (optional) | `GET …/rest/v1/platform_errors?select=id&limit=1` with **anon** key, **no** user JWT | **200** with **`[]`** (RLS: no `anon` policy); permission errors possible if grants differ — must not return other users’ rows |

**T8 note:** Global list uses **service role** on server with **no** `user_id` filter when `scope=global` and admin — confirm log/API does not return unbounded PII; review only probe-era rows.

### 4.3 Redaction confirmation (T9)

After harness POST, before cleanup (or inspect via service-role **only** for `createdErrorIds` listed in script `finally`):

- Stored `message` must **not** contain `whsec_leak`, `sk_test_leak`, or raw Bearer tokens.
- `details.access_token` (or similar) must be `[redacted]` or absent.

If harness already cleaned up, rely on harness `secrets redacted before storage` **PASS** line.

---

## 5. Cleanup (disposable data only)

The script **`finally` block** performs:

1. `DELETE FROM platform_errors WHERE id IN (<createdErrorIds>)`
2. `DELETE FROM platform_errors WHERE user_id IN (<createdUserIds>)`
3. `auth.admin.deleteUser` for each temp user

**10N.3+:** Each delete/`deleteUser` step logs **`CLEANUP_OK`** or **`CLEANUP_FAIL`** with API error text (no secrets). On failure the script prints read-only orphan SQL from `lib/verify-public-beta-monitoring-safety.ts`.

`platform_errors.user_id` is **`ON DELETE SET NULL`**: if error deletes fail, `deleteUser` can leave orphan error rows (null `user_id`).

**Manual cleanup** (only if script aborts before `finally`):

```sql
-- Run in Supabase SQL editor on aehuszoadgqtbkxsliyy ONLY after identifying probe emails/ids
-- Example: delete errors for probe users
DELETE FROM public.platform_errors
WHERE user_id IN (
  SELECT id FROM auth.users WHERE email LIKE 'mdb-mon-%@probe.local'
);
-- Orphans if user already deleted:
DELETE FROM public.platform_errors WHERE action IN ('verify-upload', 'verify-direct');
-- Then delete auth users (owner dashboard or admin API)
```

**Never** `DELETE` or `UPDATE` rows tied to non-`probe.local` emails or unknown `user_id`s.

---

## 6. Safeguards against real customer data

| Rule | Rationale |
|------|-----------|
| Use `@probe.local` harness users only for automated POST/GET | Limits blast radius |
| Do not run harness with Production **customer** credentials | Avoid writing errors attributed to real accounts |
| Do not export service-role key into shared logs | Credential leak |
| Do not use SQL `DELETE` without `WHERE` on email pattern or known probe ids | Prevents mass data loss |
| Do not run against staging URL while holding Production Supabase keys | Cross-environment corruption |
| Do not repair migration history during verification | Out of scope ([10N](./phase-10n-platform-errors-api-access-verification.md) §4) |
| Record evidence with redacted tokens | Audit trail without secrets |

---

## 7. Explicitly out of scope for this runbook

- Migration `repair 202606070003`
- RLS/policy/grant DDL
- Deploy or app code changes
- PostgREST **INSERT** probes as anon (would create data; use read-only SELECT for T10)
- Subscription/ringtone/webhook tests

---

## 8. Evidence template (owner fills after execution)

```markdown
## 10N.1 Production execution evidence
- UTC:
- Operator:
- VERIFY_BASE_URL:
- Supabase ref confirmed (identity endpoint): aehuszoadgqtbkxsliyy
- App deploy SHA (if known):
- verify-public-beta-monitoring.mjs exit code:
- T4 unauth GET status:
- T6 cross-user GET status:
- T8 owner global GET status:
- Cleanup confirmed (script or manual):
- Notes:
```

Store under `tmp/` or `docs/audits/` as owner preference — **not** committed unless redacted and approved.

---

## 9. Post-execution audit update

After owner execution, update [phase-10n-platform-errors-api-access-verification.md](./phase-10n-platform-errors-api-access-verification.md) findings **N4, N11, N12** from **NOT_VERIFIED** to **PASS** or **FAIL** with evidence pointer. Until then, master audit remains **NOT_VERIFIED** for Production runtime checks.

---

## Safety attestation (10N.1)

Preparation and documentation only. **No** Production mutations performed in this phase.