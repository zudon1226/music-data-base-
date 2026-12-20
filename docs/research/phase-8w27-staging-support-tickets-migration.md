# Phase 8W.27 — Staging migration execution (authorized)

**Date (UTC):** 2026-12-15  
**Owner authorization:** Explicit — apply `202612152030_reconcile_support_tickets_authenticated_access.sql` on staging `jzlegcbotqfzevtczwhx`, subject to preflight and stop-on-fail.  
**Migration file:** `supabase/migrations/202612152030_reconcile_support_tickets_authenticated_access.sql`  
**Staging ref:** `jzlegcbotqfzevtczwhx`  
**Production ref:** `aehuszoadgqtbkxsliyy` — **not** accessed or mutated  

**Boundaries:** Staging only. No Production, no other migrations, no env/commits/deploy/push.

---

## 1. Authorization gate

| Check | Result |
|-------|--------|
| Owner authorized exact migration on staging | **Yes** (chat authorization recorded) |
| Proceed only if preflight passes | **Yes** |

---

## 2. Independent project ref verification

| Source | Result |
|--------|--------|
| `.env.staging.local` → `NEXT_PUBLIC_SUPABASE_URL` parsed ref | **`jzlegcbotqfzevtczwhx`** |
| Production ref `aehuszoadgqtbkxsliyy` | **Not matched** — proceed allowed |
| DB connection | Via staging `DATABASE_URL` only; credentials not recorded |

---

## 3. Read-only preflight (before apply)

**Method:** Node `pg` client, read-only catalog queries. **No ticket row contents** retrieved (count only).

### 3.1 Table grants (before)

| grantee | privilege_type |
|---------|----------------|
| `postgres` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

**`authenticated`:** **no table privileges** (root cause of 8W.24 `permission denied for table support_tickets`).

**`anon`:** none listed.

### 3.2 RLS (before)

| relrowsecurity | relforcerowsecurity |
|----------------|---------------------|
| **true** | false |

### 3.3 Policies (before)

| policyname | cmd |
|------------|-----|
| `owners_insert` | INSERT |
| `owners_read` | SELECT |
| `owners_update` | UPDATE |
| `platform_admin_full_access` | ALL |

Policies were present but **ineffective for users** without table-level grants.

### 3.4 Sequence (before)

| grantee | privilege_type |
|---------|----------------|
| `authenticated` | USAGE |
| `postgres` | USAGE |
| `service_role` | USAGE |

### 3.5 Migration history (before)

Versions present: `202606090002`, `202607140004`, `202609131400`  
**Not** present: `202612152030` (expected — apply pending).

### 3.6 Row count

`support_tickets` row count: **0** (no content disclosed).

### 3.7 Legacy `authenticated` DELETE

**Absent** before apply — no extra handling required; RLS has no user delete policy.

### 3.8 Preflight verdict

**PASS** — staging ref confirmed; state consistent with 8W.25/8W.26 diagnosis (missing `authenticated` grants).

---

## 4. Migration apply (staging only)

| Step | Result |
|------|--------|
| Executed SQL file contents only | **OK** |
| Transaction | Auto-commit per statement (no explicit multi-statement txn wrapper) |
| Errors | **None** |

**Note:** `supabase_migrations.schema_migrations` was **not** auto-updated by this manual apply. Owner may record `202612152030` in migration history via normal Supabase migration workflow when convenient.

---

## 5. Post-apply verification (catalog)

### 5.1 Table grants (after)

| grantee | privilege_type |
|---------|----------------|
| **`authenticated`** | **INSERT, SELECT, UPDATE** |
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

**`authenticated` DELETE:** **absent**  
**`anon`:** **no grants** (revoke succeeded).

### 5.2 Policies (after)

Unchanged names: `owners_insert`, `owners_read`, `owners_update`, `platform_admin_full_access` (recreated idempotently).

### 5.3 Sequence (after)

`authenticated`: **USAGE** (unchanged).

---

## 6. Live support verifier (Node 22, staging only)

**Command:** `MDB_SUPPORT_VERIFY_STAGING=1 node scripts/verify-public-beta-support.mjs`  
**Node:** v22.23.5  

**Exit code:** **0**

| Live check | Result |
|------------|--------|
| DB `support_tickets.ticket_number` | **PASS** |
| Temp user sign-in | **PASS** |
| **User A create ticket** | **PASS** — ticket number **`MDB-1001`** |
| Cross-user ticket access | **PASS** (blocked) |
| Attachment upload / RLS | **PASS** |
| Unauthenticated insert | **PASS** (blocked) |
| **`temp test data cleaned up`** | **PASS** |

### 6.1 Cleanup and artifacts

| Item | Status |
|------|--------|
| Temporary Auth users deleted | **Yes** (`finally` block; cleanup step **PASS**) |
| Test ticket rows | **Removed** in cleanup (ticket created then deleted with test flow) |
| Test attachment object | **Removed** in cleanup path when `attachmentPath` set |
| Outstanding test artifacts | **None expected** |

---

## 7. What was not done

- Production database or Vercel Production env  
- Other migrations  
- Commit / push / deploy  
- Env var changes  

Unrelated WIP (`lib/founding-access.ts`, `lib/legal-acceptance-service.ts`) unchanged.

---

## 8. Verdict

### **PASS**

Staging migration applied successfully on **`jzlegcbotqfzevtczwhx`**. Preflight confirmed missing `authenticated` table grants; post-apply grants and policies match the reviewed migration. Live Node 22 verifier **exit 0** with ticket creation, ownership enforcement, authorization rejection, and cleanup confirmed.

**Production:** No action in this phase. Apply to Production only via separate owner-approved rollout after any Production preflight, if needed.