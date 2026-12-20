# Phase 10R.8 — Final 10R commit preparation audit

**Audited (UTC):** 2026-12-17T01:30:00Z  
**Branch:** `fix/phase-10r-private-media-delivery` (unchanged)  
**Baseline HEAD:** `bd95912` (Phase 10R committed)  
**Prior boundary:** [phase-10r7-verifier-and-commit-boundary-audit.md](./phase-10r7-verifier-and-commit-boundary-audit.md)  
**Production deploy:** None since `32c1a6e`.

**Attestation:** **No commit, stage, push, merge, or deploy** performed in 10R.8.

---

## 1. Working tree vs `bd95912` (summary)

| Class | Count | Notes |
|-------|-------|--------|
| Modified tracked (10R in scope) | 14 paths | See §3 |
| Modified tracked (**exclude**) | 12 paths | Billing, ringtone, launch, support verifier WIP |
| New untracked (10R in scope) | 13 paths | Download route, libs, tests |
| New untracked (**exclude**) | 80+ | Other phase audits, research, migrations, staging scripts |

10R.7 inventory **still accurate** except: `lib/sales-stripe-checkout.ts` diff is **billing WIP** (not 10R.3–10R.6) — **exclude**.

---

## 2. Group validation (A–F)

### Group A — Sales download and vault entitlement delivery

| Include | Rationale |
|---------|-----------|
| `app/api/sales/download/route.ts` | Purchase-bound byte gate |
| `lib/sales-download-entitlement.ts` | Entitlement evaluation |
| `lib/sales-download-url.ts` | API URL builder |
| `lib/sales-vault-download-url.ts` | Vault remap |
| `lib/song-audio-storage-download.ts` | Shared storage fetch (also B) |
| `app/api/sales/route.ts` | `mapSalesRowWithTrustedDownloadUrl` |
| `lib/sales-download-entitlement.test.mjs` | Tests |
| `lib/sales-vault-download-url.test.mjs` | Tests |

**Cannot commit A alone without:** `lib/sales-catalog.ts` (imports `buildSalesDownloadApiUrl`) and **B’s** shared `song-audio-storage-download.ts`.

**Standalone A:** Would leave client on HEAD (`page.tsx`) using legacy URLs until C — **server-consistent, UI inconsistent**.

---

### Group B — Producer-beat and audio private delivery

| Include | Rationale |
|---------|-----------|
| `lib/catalog-audio-delivery-url.ts` | Trusted `/api/audio` |
| `lib/catalog-audio-download-client.ts` | Client download helper |
| `lib/producer-beat-audio-metadata.ts` | Beat ↔ song trust |
| `app/api/producers/route.ts` | Trusted beat audio |
| `app/api/audio/route.ts` | Playback-only; shared downloader |
| `lib/private-media-delivery.test.mjs` | Extended static tests |
| `lib/producer-beat-private-delivery.test.mjs` | Tests |

**Cannot commit B alone without:** `song-audio-storage-download.ts` (audio + download routes). **Can** commit B without `sales-catalog.ts` — **tsc PASS** at HEAD catalog.

---

### Group C — `app/page.tsx` (10R only)

`git diff bd95912 -- app/page.tsx` → **78 lines**, all 10R.3–10R.5 (imports, vault/purchase normalizers, marketplace download URLs, authenticated vault download, beat playback).

**Verified:** No billing/ringtone hunks vs `bd95912`.

**Cannot commit C without A (and libs):** Imports `sales-download-url`, `sales-vault-download-url`, `catalog-audio-download-client` — **build breaks**.

---

### Group D — Refund entitlement + webhook

| Include | Rationale |
|---------|-----------|
| `lib/sales-refund-entitlement-sync.ts` | Refund → status + vault |
| `lib/marketplace-stripe-webhook.ts` | Marketplace `charge.refunded` path |
| `lib/sales-payment-fulfillment.ts` | `blockedRefunded` |
| `lib/sales-refund-entitlement-sync.test.mjs` | Tests + sponsor slice static |
| `scripts/verify-marketplace-payment-webhook.mjs` | 10R.6 + 10R.7 boundary checks |

**Sponsor isolation (static):** Verifier asserts sponsor `charge.refunded` slice contains `handleSponsorRefund` only, ordered **before** `revokeCompletedSalesPurchasesForStripeRefund`; Connect handlers precede sales revoke. **PASS** (see §6).

**Can commit D without C:** **Yes** — server/webhook coherent; UI may still show vault until reload.

**Should follow A:** Refund revokes download entitlements enforced by `sales-download-entitlement` (A).

---

### Group E — `package.json`

| Include (10R only) | Exclude |
|--------------------|---------|
| `verify:private-media-delivery` line expansion (5 extra test files) | `verify:public-beta-support` redaction prefix (10N WIP) |

**Must remain unstaged:** entire `verify:public-beta-support` hunk unless owner bundles 10N separately.

**Stage technique:** `git add -p package.json` and accept **only** the `verify:private-media-delivery` hunk.

---

### Group F — Audit documentation (10R series only)

| Include |
|---------|
| `docs/audits/phase-10r2-producer-beat-and-legacy-song-audit.md` |
| `docs/audits/phase-10r3-producer-beat-private-delivery-remediation.md` |
| `docs/audits/phase-10r4-sales-download-entitlement.md` |
| `docs/audits/phase-10r5-consolidated-private-media-release-review.md` |
| `docs/audits/phase-10r6-marketplace-refund-entitlement-sync.md` |
| `docs/audits/phase-10r7-verifier-and-commit-boundary-audit.md` |
| `docs/audits/phase-10r8-final-commit-preparation-audit.md` |

**Optional same PR:** Touch `public-beta-readiness-master-audit.md` / `staging-production-parity-audit.md` only if owner wants audit trail in-repo (currently untracked WIP copies).

**Exclude:** All other untracked `docs/audits/phase-10*`, `phase-8*`, `phase-9*`, `production-*`, `docs/research/*`.

---

## 3. Exact file-by-file commit grouping (recommended)

### Merge **A+B** → **Commit 1 — Server private media + sales delivery**

1. `app/api/audio/route.ts`  
2. `app/api/producers/route.ts`  
3. `app/api/sales/route.ts`  
4. `app/api/sales/download/route.ts` *(new)*  
5. `lib/catalog-audio-delivery-url.ts` *(new)*  
6. `lib/catalog-audio-download-client.ts` *(new)*  
7. `lib/producer-beat-audio-metadata.ts` *(new)*  
8. `lib/song-audio-storage-download.ts` *(new)*  
9. `lib/sales-download-entitlement.ts` *(new)*  
10. `lib/sales-download-url.ts` *(new)*  
11. `lib/sales-vault-download-url.ts` *(new)*  
12. `lib/sales-catalog.ts`  
13. `lib/private-media-delivery.test.mjs`  
14. `lib/producer-beat-private-delivery.test.mjs` *(new)*  
15. `lib/sales-download-entitlement.test.mjs` *(new)*  
16. `lib/sales-vault-download-url.test.mjs` *(new)*  
17. `scripts/verify-sales-license-auth.mjs`  

### **Commit 2 — Client sales/vault surfaces (C)**

18. `app/page.tsx`  

### **Commit 3 — Refund sync (D)**

19. `lib/sales-refund-entitlement-sync.ts` *(new)*  
20. `lib/sales-refund-entitlement-sync.test.mjs` *(new)*  
21. `lib/marketplace-stripe-webhook.ts`  
22. `lib/sales-payment-fulfillment.ts`  
23. `scripts/verify-marketplace-payment-webhook.mjs`  

### **Commit 4 — Verify script wiring (E)**

24. `package.json` — **`verify:private-media-delivery` hunk only**

### **Commit 5 — Docs (F)** *(optional separate)*

25. `docs/audits/phase-10r2-*.md` … `phase-10r8-*.md` (7 files)

**Alternative:** One squashed commit with paths 1–24 (exclude F and unrelated WIP).

---

## 4. Dependencies and safe ordering

```mermaid
flowchart LR
  AB["Commit 1 AB server"]
  C["Commit 2 page"]
  D["Commit 3 refund"]
  E["Commit 4 package.json"]
  AB --> C
  AB --> D
  D --> E
  AB --> E
```

| If committed alone | Result |
|--------------------|--------|
| **C** without **1** | **FAIL** — missing module imports |
| **D** without **1** | Builds; refund revokes rows but download gate libs missing → **inconsistent** |
| **1** without **C** | **PASS** `tsc`; API correct, UI legacy until C |
| **E** before tests land | `npm run verify:private-media-delivery` fails until Commit 1 files exist |

**Minimum safe sequence:** **1 → 2 → 3 → 4** (or **1+2+3+4** single commit). **Do not** land **2** before **1**.

---

## 5. Must remain unstaged (unrelated WIP)

| Path | Reason |
|------|--------|
| `.gitignore` | Unrelated |
| `app/api/launch/status/route.ts` | Launch WIP |
| `lib/billing/providers/stripe-provider.ts` | Billing |
| `lib/billing/stripe-safety.ts` | Billing |
| `lib/billing/subscription-service.ts` | Billing |
| `lib/founding-access.ts` | Unrelated |
| `lib/legal-acceptance-service.ts` | Unrelated |
| `lib/ringtone-purchase.ts` | Ringtone WIP |
| `lib/ringtone-stripe-checkout.ts` | Ringtone WIP |
| `lib/sponsor-stripe-checkout.ts` | Sponsor WIP |
| `lib/sales-stripe-checkout.ts` | **Live-block guard** — billing, not 10R delivery |
| `lib/signup-account-activation.test.mjs` | Unrelated |
| `scripts/verify-public-beta-support.mjs` | Support/10N WIP |
| `package.json` | `verify:public-beta-support` hunk only |
| All untracked except 10R paths in §3 | Audits, migrations, staging scripts, `lib/billing/stripe-checkout-safety.test.mjs`, `lib/platform-error-reporting.redaction.test.mjs`, `supabase/migrations/*`, `supabase/.temp/*`, etc. |

---

## 6. Sponsor refund + webhook verifier (reconfirmed)

| Check | Status |
|-------|--------|
| `node scripts/verify-marketplace-payment-webhook.mjs` | **PASS** (24/24) |
| Sponsor branch precedes marketplace revoke | Source index + verifier |
| Sponsor slice excludes sales revoke helpers | Verifier |
| Marketplace sales refund uses `revokeCompletedSalesPurchasesForStripeRefund` | Outside sponsor branch |

No live Stripe; static file reads only.

---

## 7. License PDF access gap (document only)

Refunded buyers: **`purchase_history.status = refunded`** → `GET /api/sales/download` denies bytes; **`download_vault`** rows deleted. **`license_records` not revoked.**

| Surface | File | Behavior after refund |
|---------|------|------------------------|
| List licenses | `app/api/licenses/route.ts` `GET` | Returns all `license_records` for `user_id` — **no purchase status join** |
| Create license (paid) | `app/api/licenses/route.ts` `POST` | Paid path blocked (`PAYMENT_CONFIRMATION_REQUIRED`) — unchanged |
| Grant on checkout | `lib/sales-payment-fulfillment.ts` | Upserts `license_records` with vault |
| Revoke on refund | `lib/sales-refund-entitlement-sync.ts` | Vault delete only — **no license table touch** |
| Client PDF | `app/page.tsx` — `reloadLicenseRecordsFromApi`, `downloadVaultLicense`, `downloadLicensePdf` (~10899–11007) | Can still render PDF from `visibleLicenseRecords` or synthetic `buildBeatLicenseRecord` from vault item fields even if vault row removed from API (cached client state) |
| Download bytes | `app/api/sales/download/route.ts` + `lib/sales-download-entitlement.ts` | **Denied** for `refunded` |

**No revocation policy implemented in 10R.8.**

---

## 8. Static test results (no external calls)

| Suite | Result |
|-------|--------|
| `npm run verify:private-media-delivery` | **PASS** (6/6) |
| `node scripts/verify-marketplace-payment-webhook.mjs` | **PASS** (24/24) |
| `node scripts/verify-sales-license-auth.mjs` (no `VERIFY_BASE_URL`) | **PASS** — live skipped |
| `npm run verify:media-download` | **PASS** |
| `npx tsc --noEmit` | **PASS** |

---

## 9. Remaining Production blockers (post-commit, pre-acceptance)

| Blocker | |
|---------|---|
| **Ship** 10R.3–10R.7 commits and deploy to Production | |
| **Bucket privacy** still public — 10S after deploy | |
| **Live Stripe** `charge.refunded` marketplace E2E | **NOT_VERIFIED** |
| **`platform_errors` runtime** — 10N.1 owner run | **NOT_VERIFIED** |
| **License PDF vs bytes** — product/schema follow-up | |
| **Unrelated WIP** on branch — keep out of 10R PR | |

**Android / Google Play:** **on hold**.

---

## 10. 10R.7 comparison

| 10R.7 claim | 10R.8 |
|-------------|-------|
| Groups A–F | **Validated**; **A+B merged** for `sales-catalog` + shared downloader |
| `page.tsx` all 10R | **Confirmed** vs `bd95912` |
| `sales-stripe-checkout` | **Clarified exclude** (billing) |
| `package.json` split | **Unchanged** — partial stage required |
| Verifier PASS | **Reconfirmed** |

---

## Safety attestation

Read-only git inspection and local static verifiers. **No commit staged or created.** All unrelated WIP preserved on disk.