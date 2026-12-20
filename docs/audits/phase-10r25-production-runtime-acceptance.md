# Phase 10R.25 — Production runtime acceptance (read-only)

**Executed (UTC):** 2026-12-17  
**Production SHA (verified [10R.24](./phase-10r24-production-deployment-verification.md)):** `6c4ce27a7f76204476bc5a35ad8ab44ec444dcb0`  
**Domains:** https://www.digitalmusicdatabase.com · https://digitalmusicdatabase.com  
**Criteria sources:** [10R.18](./phase-10r18-pr-and-ci-readiness.md), [10R.23](./phase-10r23-production-deployment-preflight.md) §4, [10R.24](./phase-10r24-production-deployment-verification.md), [10Q](./phase-10q-production-bucket-privacy-final-preflight.md), [10R.10](./phase-10r10-license-pdf-entitlement-remediation.md), [10R.21](./phase-10r21-final-pr-review-readiness.md), [10R.2](./phase-10r2-producer-beat-and-legacy-song-audit.md)

**Method:** Read-only HTTP probes to Production, Vercel deploy log cross-check, local static verifiers run against repo @ workspace (same tree as deployed `6c4ce27`). **No** writes, purchases, refunds, uploads, SQL, bucket changes, or new accounts.

**Authorization gap:** This runner had **no** `OWNER_LOGIN_PASSWORD`, `VERIFY_OWNER_ACCESS_TOKEN`, or local Production Supabase service credentials — **owner-authenticated** runtime cases are **NOT_VERIFIED** here (separate owner session required).

---

## Executive conclusion

| Outcome | Detail |
|---------|--------|
| **Production acceptance** | **PARTIAL PASS** — deployment identity, launch infra, clear-catalog `/api/audio`, download auth gates, and ringtone beta lock **verified** on Production. **Not** fully signed off: owner licenses/vault/sales, purchase/refund runtime, video playback, beats, and several denial-matrix rows. |
| **10S `videos.public = false`** | **May begin** only with explicit owner authorization and acceptance of **NOT_VERIFIED** video playback matrix ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md) §4 B5–B8) until a clear catalog video exists. |
| **10S `songs.public = false`** | **Do not begin** until owner completes authenticated marketplace, license, and refund runtime probes (and optional pending-song denial row). |

---

## 1. Production identity (I-series)

| ID | Endpoint / feature | Data source | Outcome | Result | Evidence (redacted) |
|----|-------------------|-------------|---------|--------|---------------------|
| I1 | `GET /api/launch/status` | Production HTTP | 200 | **PASS** | `ok: true`; **60/60** tables ready; env flags present (`hasSupabaseUrl`, `hasAnonKey`, `hasServiceRoleKey`); `nodeEnv: production`; **no secret values** in body |
| I2 | `GET /api/launch/supabase-server-identity` | Production HTTP | 200 | **PASS** | `serverProjectRef`: **`aehuszoadgqtbkxsliyy`**; `deploymentTier`: **production** (not staging `jzlegcbotqfzevtczwhx`) |
| I3 | Deploy SHA `6c4ce27` | [10R.24](./phase-10r24-production-deployment-verification.md) + Vercel build log | Ready / production | **PASS** | `dpl_J3Q8Ak6x…`; clone line `Commit: 6c4ce27`; aliases include `www.digitalmusicdatabase.com` |
| I4 | Domains serve app | Production HTTP HEAD | 200 | **PASS** | `www` and apex return **200** (HTML app) |
| I5 | Config presence | Launch status `env` object | fields true | **PASS** | URL/keys **present**; values not recorded |
| I6 | Storage buckets reachable | Launch `storageBuckets` | 11/11 Ready | **PASS** | Includes **`songs`**, **`videos`**, **`ringtone-downloads`** (names only) |

**Note:** Launch health alone does **not** prove git SHA (I3 uses Vercel evidence).

---

## 2. Static / local verification (deployed code parity)

| ID | Scope | Result | Evidence |
|----|-------|--------|----------|
| S1 | `npm run verify:private-media-delivery` | **PASS** | All 8 test modules pass (workspace tree) |
| S2 | `node scripts/verify-sales-license-auth.mjs` | **PASS** | 18 static checks + Production unauth probes (see M/L) |
| S3 | `node scripts/verify-marketplace-payment-webhook.mjs` | **PASS** | Includes sponsor branch isolation + refund sync structure |

These confirm **code on `6c4ce27`**; not a substitute for full Production runtime matrix.

---

## 3. Audio playback (A-series)

**Catalog inventory (prior audit, not re-queried via SQL):** Production **`public.songs` count = 1** ([10R.2](./phase-10r2-producer-beat-and-legacy-song-audit.md) §B.1). Row id **`497b9cfd-e752-4060-9528-5134a2ff7f37`** — folder-style `storage_path`, legacy **public** `audio_url` class.

| ID | Endpoint / feature | Data source | HTTP / outcome | Result | Evidence |
|----|-------------------|-------------|----------------|--------|----------|
| A1 | Clear catalog playback | `GET /api/audio?songId=497b9cfd-…` | **200** | **PASS** | `content-type: audio/mpeg`; **3 526 784** bytes streamed; no URL/signed link in response headers |
| A1b | Owner-authenticated playback (same song) | `/api/audio` + Bearer | — | **NOT_VERIFIED** | No owner access token in audit environment; clear-catalog path may match anonymous for this row |
| A2 | Restricted / pending song denied | `/api/audio` pending id | — | **NOT_VERIFIED** | **No** pending/hold song row on Production ([10R.2](./phase-10r2-producer-beat-and-legacy-song-audit.md)) |
| A2b | Missing song denied | `GET /api/audio?songId=00000000-0000-0000-0000-000000000000` | **404** JSON | **PASS** | `code: NOT_FOUND` |
| A3 | No public-URL fallback on locked Production ref | Code @ `6c4ce27` + A1 byte delivery | 200 stream | **PASS** | `isPrivateSongsBucketPlaybackRequired()` true for **`aehuszoadgqtbkxsliyy`** (`lib/song-private-bucket-policy.ts`); `resolveSongAudioStorageDownload` skips public HTTP fetch when required; successful stream implies **service-role `download`** path for eligible row |
| A3b | Direct anon `storage/v1/object/public/songs/…` | Storage HTTP | — | **NOT_VERIFIED** | Object path not recorded in audits; bucket still **`public: true`** ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md)) — parallel public URL may still exist at Storage layer until **10S** |

---

## 4. Video playback (V-series)

| ID | Endpoint / feature | Data source | HTTP / outcome | Result | Evidence |
|----|-------------------|-------------|----------------|--------|----------|
| V1 | Production video inventory | [10Q](./phase-10q-production-bucket-privacy-final-preflight.md) / [10P](./phase-10p-production-video-policy-migration-result.md) | — | **NOT_VERIFIED** | Documented **0** clear catalog videos — no eligible row |
| A4 | `POST /api/videos/{clearId}/playback` → signed delivery | Production HTTP | — | **NOT_VERIFIED** | No clear video id |
| A5 | Pending / foreign playback denied | Production HTTP | — | **NOT_VERIFIED** | No fixture rows |
| V2 | Missing id handling | `POST …/00000000-…/playback` | **404** | **PASS** (negative only) | `code: NOT_FOUND`, `error: Video not found.` — no `signedUrl` in body |

---

## 5. Producer beats and marketplace (M-series)

| ID | Endpoint / feature | Data source | HTTP / outcome | Result | Evidence |
|----|-------------------|-------------|----------------|--------|----------|
| A6 | Producer beats playback | `GET /api/producers` | 200 | **NOT_VERIFIED** | `beats: []` (count **0**); **2** profiles; no beat row to exercise delivery |
| M1 | Completed purchase → `GET /api/sales/download` bytes | `/api/sales/download` | — | **NOT_VERIFIED** | Requires authenticated user with **completed** `purchase_history` — no token; no purchase ids probed |
| M2 | Unpaid / unauthenticated download denied | `GET /api/sales/download?itemType=song&itemId=497b9cfd-…` | **401** | **PASS** | `code: UNAUTHORIZED` (not public storage redirect) |
| M2b | Wrong item (authenticated) | same + Bearer | — | **NOT_VERIFIED** | No owner token |
| M3 | Vault uses `/api/sales/download` | Static verifier S2 | — | **PASS** (static) | `verify-sales-license-auth.mjs` catalog/vault/url checks |
| M4 | Pending purchase → no vault bytes | Runtime | — | **NOT_VERIFIED** | No pending purchase fixture + auth |

---

## 6. License PDFs (L-series)

| ID | Endpoint / feature | Data source | HTTP / outcome | Result | Evidence |
|----|-------------------|-------------|----------------|--------|----------|
| L0 | `GET /api/licenses` unauthenticated | Production HTTP | **401** | **PASS** | `error: Missing or invalid authorization token.` |
| L1 | Free licenses visible | GET + owner session | — | **NOT_VERIFIED** | Auth required |
| L2 | Paid license requires completed purchase | GET + owner | — | **NOT_VERIFIED** | Auth required |
| L3 | Refunded paid withheld | GET + owner | — | **NOT_VERIFIED** | Auth + known refunded row |
| L4 | Ambiguous `transaction_id` withheld | Static + optional row | — | **PASS** (static) | `filterLicenseRowsForCompletedPurchaseEntitlement` tests pass (S1) |
| L5 | Paid PDF client re-checks GET | Static `app/page.tsx` | — | **PASS** (static) | S2 `downloadLicensePdf` / `reloadLicenseRecordsFromApi` markers |

---

## 7. Refund and payment behavior (R / P-series)

| ID | Endpoint / feature | Data source | Outcome | Result | Evidence |
|----|-------------------|-------------|---------|--------|----------|
| R1 | Full `charge.refunded` → purchase + vault sync | Production Stripe | — | **NOT_VERIFIED** | No TEST refund fired |
| R2 | `license_records` delete on full refund | Production DB | — | **NOT_VERIFIED** | No post-refund read |
| R3 | Partial refund → license kept | Static tests | — | **PASS** (static) | `sales-refund-entitlement-sync.test.mjs` |
| R4 | Sponsor refund branch isolated | Static webhook verifier | — | **PASS** (static) | S3 sponsor branch checks |
| P1 | Beta paid ringtone lock | `GET /api/ringtones/marketplace` | 200 | **PASS** | `publicBetaPaidPurchaseLocked: true`; `paidCheckoutAvailable: false`; `paymentMode: live`; `ownerTestCheckout: false` |
| P1b | Beta paid **sales** checkout lock | Authenticated POST `/api/sales` | — | **NOT_VERIFIED** | Checkout requires Bearer; lock logic in `public-beta-sales-checkout` not exercised live |
| P2 | Live Stripe customer checkout guard | Static `lib/billing/stripe-safety.ts` on `main` | — | **PASS** (static) | Merged on `6c4ce27`; not live-probed without checkout attempt |
| P3 | Ringtone vs sales refund isolation | Static | — | **PASS** (static) | Separate buckets + webhook branches (S3) |

**Production unauth sales probes (from S2 live section):**

| Probe | Status | Result |
|-------|--------|--------|
| POST `/api/sales` checkout without token | **401** | **PASS** |
| GET `/api/licenses?userId=…` without token | **401** | **PASS** |

---

## 8. Sponsor and ringtone isolation

| ID | Feature | Data source | Result | Evidence |
|----|---------|-------------|--------|----------|
| I7 | Ringtone marketplace independent surface | `GET /api/ringtones/marketplace` | **PASS** | 200 JSON; beta lock fields exposed; uses **`ringtone-*`** buckets in launch checklist (not `songs`/`videos` privacy) |
| I8 | Sponsor checkout | `POST /api/sponsors/checkout` empty body | **NOT_VERIFIED** (negative) | **400** `userId is required` — does not prove sponsor/refund isolation; isolation **static** via S3 |
| I9 | Sales download vs ringtone download paths | Code + launch buckets | **PASS** (static)** | Sales: `/api/sales/download`; ringtone: ticket/download routes on **`ringtone-downloads`** ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md) §2) |

---

## 9. Behavior classification summary

| Category | Items |
|----------|--------|
| **Verified Production runtime** | I1–I6, A1, A2b, A3 (with code), M2, L0, V2 (404 only), P1, ring unauth sales/license 401 |
| **Previously passed local/static** | S1–S3, M3, L4–L5, R3–R4, P2–P3, I8 sponsor isolation structure |
| **NOT_VERIFIED (data/auth)** | A1b, A2, A3b, A4–A5, A6, M1/M2b/M4, L1–L3, R1–R2, P1b, full video matrix |

---

## 10. Phase 10S gate (bucket privacy)

| Prerequisite | Status |
|--------------|--------|
| App **`6c4ce27`** on Production | **Met** ([10R.24](./phase-10r24-production-deployment-verification.md)) |
| 10P video RLS on Production | **Met** ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md)) |
| Runtime acceptance §4 complete | **Not met** — partial only (this audit) |
| Buckets `videos` / `songs` `public` | Still **`true`** ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md)) |

### Can **`videos.public = false`** begin?

**Conditional yes** — technical order allows **videos first** ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md) §5), and deployed code expects private video behavior on Production ref. **However:** playback checks **B5–B8** remain **NOT_VERIFIED** (zero videos). Owner should either publish a minimal clear test video before flip or accept post-flag verification debt.

### Can **`songs.public = false`** begin?

**No** — only one clear song exercised anonymously; marketplace downloads, licenses, refunds, and pending denial cases are **NOT_VERIFIED** with owner auth. Legacy row still has **public_songs_url** class ([10R.2](./phase-10r2-producer-beat-and-legacy-song-audit.md)); **songs** flip stays **blocked** until owner runtime completion + explicit **10S** authorization.

---

## 11. Remaining blockers (ordered)

1. **Owner session** — run `VERIFY_BASE_URL=https://www.digitalmusicdatabase.com VERIFY_OWNER_ACCESS_TOKEN=… node scripts/verify-sales-license-auth.mjs` (live cases 2–9) and manual vault/license/refund checks ([10R.23](./phase-10r23-production-deployment-preflight.md) §4).
2. **Video fixture** — at least one **clear** catalog video for signed playback matrix.
3. **Purchase fixtures** — completed / pending / refunded rows if entitlement denial testing required (read-only SELECT only; no new charges).
4. **10S execution** — separate owner SQL/dashboard authorization per [10Q](./phase-10q-production-bucket-privacy-final-preflight.md) §5.

---

## 12. Workspace boundaries

- **10R.16** stash `stash@{0}`: **preserved**
- Unrelated WIP: **unchanged**
- No commits staged in 10R.25

---

*End of 10R.25 runtime acceptance.*