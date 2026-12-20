# Phase 10R.5 — Consolidated private-media release review

**Audited (UTC):** 2026-12-16T19:15:00Z  
**Branch:** `fix/phase-10r-private-media-delivery`  
**HEAD commit:** `bd95912` (Phase 10R) — **10R.3–10R.5 uncommitted**  
**Production deploy:** `32c1a6e` — **not verified here**

---

## 1. Delivery architecture (source inspection)

| Flow | URL / mechanism | Authorization | Public bucket fallback (locked refs) |
|------|-----------------|---------------|--------------------------------------|
| Ordinary song playback | `GET /api/audio?path&songId` via `getAudioPlaybackUrl` | Catalog moderation + owner/admin (`evaluateSongAudioPlaybackAccess`) | **No** — `resolveSongAudioStorageDownload` skips public fetch when `isPrivateSongsBucketPlaybackRequired()` |
| Video playback | `POST /api/videos/[id]/playback` → signed URL | `evaluateVideoSignedPlaybackAccess` | **No** public video URL in UI on locked refs (`canonical-video`, queue) |
| Producer-beat playback | Same as song (`storage_path` / linked `songId`) | Moderation via underlying song | **No** |
| Marketplace cart URL | `/api/sales/download?…` (stored on cart row) | Not used until checkout + vault | N/A |
| Sales catalog resolve | Server `buildSalesDownloadApiUrl` | N/A (URL only) | N/A |
| Vault / purchase download | `/api/sales/download` only (10R.5 remaps legacy) | `purchase_history.status === 'completed'` + session user + beat `license_type` | **No** |
| Paid beat download | `/api/sales/download?itemType=beat&licenseType=` | Completed purchase matching license line | **No** |
| Premium listener song/video file | `/api/songs/[id]/download`, `/api/videos/[id]/download` | Subscription entitlement (separate from sales) | Service-role after subscription gate |
| Ringtone | `/api/ringtones/download/[ticket]` | Ticket + ringtone buckets | **Unchanged** — not songs/videos catalog |

---

## 2. Entitlement enforcement (`GET /api/sales/download`)

| Check | Verified by |
|-------|-------------|
| Session-only identity (`requireAuthenticatedSalesUser`, no claimed user on download route) | Source + static verifier |
| Purchase scoped to session `user_id` + `item_id` + `item_type` | `authorizeSalesCatalogDownload` |
| Only `completed` grants bytes | `evaluatePurchaseRowsForSalesDownload` + tests |
| `pending` → `PAYMENT_CONFIRMATION_REQUIRED` | Tests |
| `refunded`, `cancelled`, `failed` → `ENTITLEMENT_REVOKED` | Tests |
| Beat `license_type` match | Tests |
| Storage from DB (`resolveSalesItemTrustedStoragePath`) — not client URL | Source |
| Service-role download after entitlement | `resolveSongAudioStorageDownload` |
| Missing beat license / item metadata → fail closed | Vault resolver + tests |

**Playback** remains on `/api/audio` without purchase check (by design).

---

## 3. Refund, cancellation, chargeback, revocation (actual code)

| Path | Updates `purchase_history.status`? | Evidence |
|------|-----------------------------------|----------|
| Free / paid checkout (`POST /api/sales` checkout) | Sets `pending` or `completed` | `app/api/sales/route.ts` |
| Stripe checkout complete (`sales_pending_checkout`) | `pending` → `completed` + vault | `completePendingSalesFromStripeSession` in `lib/sales-payment-fulfillment.ts`; webhook `lib/marketplace-stripe-webhook.ts` |
| Stripe `charge.refunded` (marketplace) | **Addressed in 10R.6** — entitlement + earnings | [10R.6](./phase-10r6-marketplace-refund-entitlement-sync.md) |
| Admin billing refund | Updates **`billing` payments**, not `purchase_history` | `lib/billing/admin-service.ts` |
| Manual DB / admin sales revoke | **No dedicated route found** | — |
| `license_records` delete | **No** automatic download revoke | Schema has no `revoked` flag |

**Risk:** A refunded Stripe charge may still leave `purchase_history.status === 'completed'` unless a **future** webhook patch sets `refunded` and removes vault rows. Download gate **would** honor `refunded` if status were updated (tested); **automatic update is not implemented**.

**Cancellation:** Checkout abandon → rows may stay `pending` (denied for download). `cancelled` / `failed` are schema-valid (`202608110001`) but **no writer path found** in marketplace sales code (tests only).

---

## 4. Legacy vault remediation (10R.5)

**Problem:** Stored `download_vault.download_url` could be `/api/audio?…`, allowing catalog-moderation-only bytes without purchase check.

**Fix:** `resolveTrustedVaultDownloadUrl` rebuilds `/api/sales/download` from `item_type`, `item_id`, `license_type`. Legacy `/api/audio` or public songs URLs are **not** used for vault clicks.

| Surface | Behavior |
|---------|----------|
| `GET /api/sales` vault/cart/purchase rows | `mapSalesRowWithTrustedDownloadUrl` |
| Client normalize (cart, purchase, vault) | Same resolver |
| `openDownloadVaultItem` | Resolver at click; **no** `/api/audio` branch |
| Beat without `license_type` | Fail closed — user must refresh via API/checkout |

**Automated:** `lib/sales-vault-download-url.test.mjs` — **PASS**

---

## 5. Verification matrix

| Verifier | Result |
|----------|--------|
| `lib/sales-download-entitlement.test.mjs` | **PASS** |
| `lib/sales-vault-download-url.test.mjs` | **PASS** |
| `lib/producer-beat-private-delivery.test.mjs` | **PASS** |
| `lib/private-media-delivery.test.mjs` | **PASS** |
| `npm run verify:private-media-delivery` | **PASS** |
| `node scripts/verify-sales-license-auth.mjs` | **PASS** |
| `npm run verify:media-download` | **PASS** |
| `npx tsc --noEmit` | **PASS** |
| ESLint (10R.5 sales/vault paths) | **0 errors** |
| Production HTTP / handset | **NOT_VERIFIED** |
| Stripe refund → purchase status E2E | **NOT_VERIFIED** (path absent) |

---

## 6. Files changed in Phase 10R.5 only

| File |
|------|
| `lib/sales-vault-download-url.ts` |
| `lib/sales-vault-download-url.test.mjs` |
| `app/api/sales/route.ts` |
| `app/page.tsx` (vault/cart/purchase normalize + `openDownloadVaultItem`) |
| `lib/sales-download-entitlement.test.mjs` (failed status) |
| `scripts/verify-sales-license-auth.mjs` |
| `package.json` (`verify:private-media-delivery` chain) |
| `docs/audits/phase-10r5-consolidated-private-media-release-review.md` |

---

## 7. Narrow commit file list (10R + 10R.3 + 10R.4 + 10R.5)

**Already committed:** `bd95912` (10R core).

**Proposed uncommitted scope (exclude billing/launch/ringtone-checkout WIP):**

- `app/api/audio/route.ts`
- `app/api/producers/route.ts`
- `app/api/sales/download/route.ts`
- `app/api/sales/route.ts`
- `app/api/upload-audio/route.ts` (if part of 10R tree)
- `app/api/videos/route.ts` (if part of 10R tree)
- `app/page.tsx` *(contains unrelated edits — commit boundary needs owner review or split)*
- `lib/catalog-audio-delivery-url.ts`
- `lib/catalog-audio-download-client.ts`
- `lib/producer-beat-audio-metadata.ts`
- `lib/producer-beat-private-delivery.test.mjs`
- `lib/private-media-delivery.test.mjs`
- `lib/sales-catalog.ts`
- `lib/sales-download-entitlement.ts`
- `lib/sales-download-entitlement.test.mjs`
- `lib/sales-download-url.ts`
- `lib/sales-vault-download-url.ts`
- `lib/sales-vault-download-url.test.mjs`
- `lib/song-audio-storage-download.ts`
- `lib/song-private-bucket-policy.ts` (10R)
- `lib/canonical-video.ts`, `lib/desktop-media-queue.ts` (10R)
- `package.json` *(script lines only if split)* 
- `scripts/verify-sales-license-auth.mjs`
- `docs/audits/phase-10r*.md` + master/parity updates

**Release readiness:** **READY FOR REVIEW** for private-media + sales download **code**; **BLOCKED** on deploy, bucket privacy (10S), and **marketplace refund → `purchase_history` sync** (separate hardening phase).

---

## 8. Safety attestation

No commit, push, deploy, DB, Storage, migrations, env, or paid API calls in this phase.