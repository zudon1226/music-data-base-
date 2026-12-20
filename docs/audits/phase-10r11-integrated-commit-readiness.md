# Phase 10R.11 — Integrated private-media commit readiness audit

**Audited (UTC):** 2026-12-17  
**Branch:** `fix/phase-10r-private-media-delivery`  
**HEAD (committed):** `bd95912` — `fix(media): prepare private bucket delivery`  
**Merge-base with `main`:** `3b28842` (`main` tip at audit time)  
**Branch vs `main`:** **1 commit ahead** (`bd95912`), **0 behind**  
**Working tree:** **26 modified tracked**, **135 untracked**, **0 staged**  
**Production app (reference):** `32c1a6e` — **does not** include 10R.3–10R.10 WIP  
**Prior plans:** [10R.8](./phase-10r8-final-commit-preparation-audit.md) (24-path bundle through refund), [10R.10](./phase-10r10-license-pdf-entitlement-remediation.md) (license PDF code)

**Attestation:** Read-only audit — **no** stage, commit, push, merge, deploy, DB/Storage writes, or live Stripe.

---

## 1. Executive summary

| Question | Answer |
|----------|--------|
| **Is one integrated 10R commit safe?** | **Yes**, if staging uses the **exact allowlist** in §5.1 and **excludes** all paths in §6. `tsc` and targeted verifiers **PASS** on current tree. |
| **Multiple commits?** | **Yes**, dependency-ordered plan in §4 — **5 functional commits + optional docs commit**. |
| **Standalone 10R.10 only?** | **Not safe** without `git add -p` on `app/page.tsx` and without **10R.3–10R.6** server/refund foundations (§7). |
| **10R.8 plan still valid?** | **Mostly** — extend with **10R.9/10R.10** license paths (§3). |

---

## 2. Working-tree inventory (vs `bd95912`)

### 2.1 Modified tracked (26)

| Path | 10R bundle | Notes |
|------|------------|--------|
| `app/api/audio/route.ts` | **Include** | 10R.2/10R.3 playback + shared downloader |
| `app/api/producers/route.ts` | **Include** | Trusted beat audio URLs |
| `app/api/sales/route.ts` | **Include** | Vault download remap |
| `app/api/licenses/route.ts` | **Include** | **10R.10** GET entitlement filter |
| `app/page.tsx` | **Include** | 10R.3–10R.5 client + **10R.10** license PDF hardening |
| `lib/marketplace-stripe-webhook.ts` | **Include** | Marketplace `charge.refunded` |
| `lib/private-media-delivery.test.mjs` | **Include** | Static delivery tests |
| `lib/sales-catalog.ts` | **Include** | Sales download API URLs |
| `lib/sales-payment-fulfillment.ts` | **Include** | `blockedRefunded` |
| `package.json` | **Partial** | `verify:private-media-delivery` hunk only (§5.1) |
| `scripts/verify-marketplace-payment-webhook.mjs` | **Include** | 10R.6/10R.7 boundaries |
| `scripts/verify-sales-license-auth.mjs` | **Include** | Sales + license static + 10R.10 asserts |
| `.gitignore` | **Exclude** | Unrelated |
| `app/api/launch/status/route.ts` | **Exclude** | Launch WIP |
| `lib/billing/providers/stripe-provider.ts` | **Exclude** | Billing |
| `lib/billing/stripe-safety.ts` | **Exclude** | Billing |
| `lib/billing/subscription-service.ts` | **Exclude** | Billing |
| `lib/founding-access.ts` | **Exclude** | Unrelated |
| `lib/legal-acceptance-service.ts` | **Exclude** | Unrelated |
| `lib/ringtone-purchase.ts` | **Exclude** | Ringtone WIP |
| `lib/ringtone-stripe-checkout.ts` | **Exclude** | Ringtone WIP |
| `lib/sales-stripe-checkout.ts` | **Exclude** | Paid checkout lock / billing (not 10R delivery) |
| `lib/signup-account-activation.test.mjs` | **Exclude** | Signup WIP |
| `lib/sponsor-stripe-checkout.ts` | **Exclude** | Sponsor WIP |
| `scripts/verify-public-beta-monitoring.mjs` | **Exclude** | 10N WIP |
| `scripts/verify-public-beta-support.mjs` | **Exclude** | 10N / support WIP |

### 2.2 Untracked — 10R in scope (28 paths)

| Path |
|------|
| `app/api/sales/download/route.ts` |
| `lib/catalog-audio-delivery-url.ts` |
| `lib/catalog-audio-download-client.ts` |
| `lib/producer-beat-audio-metadata.ts` |
| `lib/song-audio-storage-download.ts` |
| `lib/sales-download-entitlement.ts` |
| `lib/sales-download-url.ts` |
| `lib/sales-vault-download-url.ts` |
| `lib/sales-refund-entitlement-sync.ts` |
| `lib/producer-beat-private-delivery.test.mjs` |
| `lib/sales-download-entitlement.test.mjs` |
| `lib/sales-vault-download-url.test.mjs` |
| `lib/sales-refund-entitlement-sync.test.mjs` |
| `lib/license-pdf-entitlement.ts` |
| `lib/license-pdf-entitlement.test.mjs` |
| `lib/license-pdf-entitlement-static.test.mjs` |
| `docs/audits/phase-10r2-producer-beat-and-legacy-song-audit.md` |
| `docs/audits/phase-10r3-producer-beat-private-delivery-remediation.md` |
| `docs/audits/phase-10r4-sales-download-entitlement.md` |
| `docs/audits/phase-10r5-consolidated-private-media-release-review.md` |
| `docs/audits/phase-10r6-marketplace-refund-entitlement-sync.md` |
| `docs/audits/phase-10r7-verifier-and-commit-boundary-audit.md` |
| `docs/audits/phase-10r8-final-commit-preparation-audit.md` |
| `docs/audits/phase-10r9-license-pdf-entitlement-audit.md` |
| `docs/audits/phase-10r10-license-pdf-entitlement-remediation.md` |
| `docs/audits/phase-10r11-integrated-commit-readiness.md` *(this file)* |
| `docs/audits/public-beta-readiness-master-audit.md` *(optional pointer refresh)* |
| `docs/audits/staging-production-parity-audit.md` *(optional pointer refresh)* |

### 2.3 Untracked — exclude (107+)

All other untracked paths: `docs/audits/phase-10{a–q,n*}`, `phase-8*`, `phase-9*`, `production-*`, `docs/research/*`, `scripts/verify-staging-*`, `scripts/compare-staging-*`, `scripts/verify-auth-login-submit.mjs`, `lib/billing/stripe-checkout-safety.test.mjs`, `lib/launch-table-readiness*`, `lib/platform-error-reporting*`, `lib/verify-public-beta-monitoring-safety*`, `lib/support-tickets-db-contract.test.mjs`, `lib/auth-password-recovery-flow.test.mjs`, `supabase/migrations/*`, `supabase/.temp/*`, etc.

---

## 3. Reconciliation: 10R.8 → 10R.9/10R.10

| 10R.8 element | 10R.11 update |
|---------------|----------------|
| 24-path code allowlist (commits 1–4) | **Unchanged** for 10R.3–10R.8 scope |
| License PDF gap (§7 document-only) | **Closed in WIP** by 10R.10: `license-pdf-entitlement`, GET filter, refund row delete, client paid-PDF gates |
| `app/api/licenses/route.ts` | **Not** in 10R.8 list — **added** (modified) |
| `lib/license-pdf-entitlement.*` | **Added** (3 new files) |
| `package.json` `verify:private-media-delivery` | **Extended** with refund + license PDF tests (still **one hunk** to stage) |
| `verify-sales-license-auth.mjs` | **Extended** with license GET filter + client PDF asserts |
| `app/page.tsx` | 10R.8 ~78 lines → **~161 lines** vs `bd95912` (vault/sales + license client) |
| Docs commit | **+** `phase-10r9`, `phase-10r10`, `phase-10r11` |

**10R.8 §7 statements** (license list not joined; refund does not touch `license_records`) are **obsolete on WIP tree** — superseded by 10R.10 implementation; **Production** still matches old behavior until deploy.

---

## 4. Dependency-ordered commit groups (alternative to single squash)

```mermaid
flowchart TD
  C1["Commit 1: Server delivery A+B"]
  C2["Commit 2: License entitlement + GET API"]
  C3["Commit 3: Refund + webhook + fulfillment"]
  C4["Commit 4: Client page.tsx"]
  C5["Commit 5: package.json verify wiring"]
  C6["Commit 6: 10R docs optional"]
  C1 --> C2
  C1 --> C3
  C2 --> C3
  C2 --> C4
  C3 --> C4
  C1 --> C4
  C4 --> C5
  C1 --> C5
```

| Commit | Allowlist | Depends on |
|--------|-----------|------------|
| **1 — Server delivery** | §5.2 paths 1–17 | `bd95912` |
| **2 — License PDF server** | §5.2 paths 18–21 | Commit 1 (shared auth/catalog patterns; builds standalone with 1) |
| **3 — Refund sync** | §5.2 paths 22–26 | Commits 1–2 (`sales-refund-entitlement-sync` dynamic-imports `license-pdf-entitlement`) |
| **4 — Client** | §5.2 path 27 | Commits 1–3 (imports delivery libs + `/api/licenses` behavior) |
| **5 — Verify wiring** | §5.2 path 28 + `verify-sales-license-auth` *(already in 1)* | Commits 1–4 tests exist |
| **6 — Docs** | §5.3 | Optional |

**Do not** land commit **4** before **1** (missing modules). **Do not** land commit **3** before **2** (license revocation helper).

---

## 5. Exact allowlists

### 5.1 Single integrated commit (recommended)

Stage **only** these **27 code/script paths** + **`package.json` partial**:

1. `app/api/audio/route.ts`  
2. `app/api/producers/route.ts`  
3. `app/api/sales/route.ts`  
4. `app/api/sales/download/route.ts`  
5. `app/api/licenses/route.ts`  
6. `lib/catalog-audio-delivery-url.ts`  
7. `lib/catalog-audio-download-client.ts`  
8. `lib/producer-beat-audio-metadata.ts`  
9. `lib/song-audio-storage-download.ts`  
10. `lib/sales-download-entitlement.ts`  
11. `lib/sales-download-url.ts`  
12. `lib/sales-vault-download-url.ts`  
13. `lib/sales-catalog.ts`  
14. `lib/sales-refund-entitlement-sync.ts`  
15. `lib/license-pdf-entitlement.ts`  
16. `lib/marketplace-stripe-webhook.ts`  
17. `lib/sales-payment-fulfillment.ts`  
18. `lib/private-media-delivery.test.mjs`  
19. `lib/producer-beat-private-delivery.test.mjs`  
20. `lib/sales-download-entitlement.test.mjs`  
21. `lib/sales-vault-download-url.test.mjs`  
22. `lib/sales-refund-entitlement-sync.test.mjs`  
23. `lib/license-pdf-entitlement.test.mjs`  
24. `lib/license-pdf-entitlement-static.test.mjs`  
25. `app/page.tsx`  
26. `scripts/verify-marketplace-payment-webhook.mjs`  
27. `scripts/verify-sales-license-auth.mjs`  
28. `package.json` — **interactive hunk**: accept **only** the `verify:private-media-delivery` line change; **reject** `verify:public-beta-support` prefix change  

**Optional same PR (docs):** §5.3

**Staging rule:** Explicit `git add <path>` per file — **never** `git add .`, `-A`, or wildcards.

### 5.2 Multi-commit path index (same 28 code paths)

| # | Path | Commit |
|---|------|--------|
| 1–4 | `app/api/audio`, `producers`, `sales`, `sales/download` | 1 |
| 5 | `app/api/licenses/route.ts` | 2 |
| 6–13 | `lib/catalog-*`, `producer-beat-audio-metadata`, `song-audio-storage-download`, `sales-download-*`, `sales-vault-*`, `sales-catalog` | 1 |
| 14 | `lib/sales-refund-entitlement-sync.ts` | 3 |
| 15 | `lib/license-pdf-entitlement.ts` | 2 |
| 16–17 | `lib/marketplace-stripe-webhook.ts`, `lib/sales-payment-fulfillment.ts` | 3 |
| 18–24 | `lib/*.test.mjs` (delivery, beat, sales, refund, license ×2), `private-media-delivery.test.mjs` | 1 / 2 / 3 per file grouping above |
| 25 | `app/page.tsx` | 4 |
| 26–27 | `scripts/verify-marketplace-payment-webhook.mjs`, `verify-sales-license-auth.mjs` | 1 + 3 (split by owner) or **5** |
| 28 | `package.json` (partial) | 5 |

*Practical split:* keep **all test files** with their implementation commit; keep both verifiers with commit **3** or **5**.

### 5.3 Documentation allowlist (optional commit 6)

- `docs/audits/phase-10r2-producer-beat-and-legacy-song-audit.md` through `phase-10r11-integrated-commit-readiness.md` (10 files)  
- Optionally: `docs/audits/public-beta-readiness-master-audit.md`, `docs/audits/staging-production-parity-audit.md` if owner wants in-repo pointers in same PR  

---

## 6. Must remain unstaged (unchanged from 10R.8 + 10N)

See §2.1 **Exclude** rows and §2.3. Notably:

- **Billing / beta checkout file edits:** `lib/sales-stripe-checkout.ts` — **do not bundle**; `lib/public-beta-sales-checkout` (unchanged) still enforces paid sales lock on Production.
- **Ringtone / sponsor:** modified ringtone and sponsor checkout files stay out; webhook verifier confirms **sponsor branch isolation** and **no** sales revoke inside sponsor slice.
- **10N monitoring/support:** `verify-public-beta-monitoring.mjs`, `verify-public-beta-support.mjs`, `package.json` public-beta-support hunk, redaction test file untracked.

---

## 7. Standalone 10R.10 — blockers

| Dependency | Why it blocks isolated 10R.10 |
|------------|----------------------------------|
| `app/page.tsx` (10R.3–10R.5 hunks) | Same file as 10R.10 client work; **cannot** commit 10R.10 without `git add -p` or shipping full `page.tsx` |
| `lib/sales-refund-entitlement-sync.ts` (10R.6) | License row delete is integrated into refund path |
| `lib/license-pdf-entitlement.ts` | GET filter + refund revocation pairs |
| `scripts/verify-sales-license-auth.mjs` | Mixed sales-download + license assertions from 10R.4–10R.10 |
| `package.json` `verify:private-media-delivery` | Chain includes non–10R.10 delivery tests (intentional integration) |
| `lib/sales-payment-fulfillment.ts` | Paid license grant binds `transaction_id`; refund/list semantics assume fulfillment shape |
| Production verification | **None** — standalone commit would still need full bundle deploy for acceptance |

**Minimum for logically complete 10R.10:** paths **5, 14–15, 18–24 (license+refund tests), 25, 27** plus **refund/webhook libs (16–17)** and **client delivery (25)** if not patching.

---

## 8. Domain review checklist

| Domain | WIP status |
|--------|------------|
| Private audio/video delivery | `/api/audio` playback gate; `song-audio-storage-download`; video policy tests in `verify:private-media-delivery` |
| Producer beat metadata/playback | `producer-beat-audio-metadata`, producers route, catalog URLs |
| Marketplace/vault download | `GET /api/sales/download`, vault remap, client authenticated download |
| Refund sync/idempotency | Full refund only; vault delete + purchase `refunded`; **license delete** (10R.10) |
| License PDF entitlement | GET filter; free `free-*`; fail-closed ambiguous paid IDs |
| Sponsor isolation | Verifier **PASS** — sponsor `charge.refunded` before marketplace revoke |
| Ringtone independence | Excluded WIP files; verifier markers unchanged |
| Beta checkout locks | **`sales-stripe-checkout` excluded** from bundle; fulfillment `blockedRefunded` **included** |
| Client fallback/stale cache | Paid PDF re-checks GET; `replaceLicenseRecordsForUserFromApi`; localStorage bootstrap caveat remains |
| Package scripts/tests | `verify:private-media-delivery` 8 modules; `verify:media-download` **PASS** (orthogonal premium listener) |

### Known limitations (still true after commit)

1. **Downloaded PDFs** cannot be remotely revoked.  
2. **Partial refunds** retain licenses (and entitlements).  
3. **Ambiguous legacy paid `transaction_id`** — fail closed on GET.  
4. **`GET /api/audio` playback** vs **`GET /api/sales/download`** — distinct entitlement models (by design).  
5. **Production runtime** — **NOT_VERIFIED** for 10R.3–10R.10.  
6. **Bucket `public` flags** — still **Production** concern ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md)); app remediation does not flip buckets.

---

## 9. Verification (current working tree)

| Command | Result |
|---------|--------|
| `npm run verify:private-media-delivery` | **PASS** (8 modules) |
| `npm run verify:media-download` | **PASS** |
| `node scripts/verify-marketplace-payment-webhook.mjs` | **PASS** (24/24) |
| `node scripts/verify-sales-license-auth.mjs` | **PASS** (live skipped) |
| `npx tsc --noEmit` | **PASS** |
| `npx eslint` on `app/api/audio`, `producers`, `sales`, `licenses`, `lib/sales-refund-entitlement-sync`, `lib/license-pdf-entitlement`, `lib/marketplace-stripe-webhook` | **PASS** (2 pre-existing **warnings** in `producers/route.ts` unused imports) |

---

## 10. Remaining risks

| Risk | Severity |
|------|----------|
| Accidental staging of billing/ringtone/10N WIP | **High** — use §5.1 explicit adds only |
| `package.json` dual hunk | **Medium** — must use `git add -p` |
| Deploy without bucket privacy (10Q/10S) | **High** for security acceptance |
| Refund/license E2E on Production | **Medium** — static PASS only |
| Stale client license list until reload | **Low** — documented in 10R.10 |

---

## 11. Next safe milestone

1. Owner stages **§5.1** allowlist (or §4 sequence) with **no** broad adds.  
2. Single commit message covering private media + refund + license PDF parity.  
3. Deploy to Production; run owner acceptance: vault download, refund probe, license list/PDF, beat playback.  
4. Execute **10S** bucket privacy only after app SHA verified.

---

*End of 10R.11 audit.*