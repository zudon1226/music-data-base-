# Phase 10R.4 — Purchase-bound sales download authorization

**Audited (UTC):** 2026-12-16T19:00:00Z  
**Branch:** `fix/phase-10r-private-media-delivery`  
**Base commit:** `bd95912` (10R) + uncommitted 10R.3/10R.4 WIP  
**Production deploy:** `32c1a6e` — **no deploy in this phase**

---

## 1. Objective

Close the gap where marketplace/sales vault downloads could use `/api/audio` (catalog moderation only) without verifying purchase entitlement.

---

## 2. Authorization model (sources of truth)

| Question | Authoritative record | Rule |
|----------|---------------------|------|
| Completed purchase | `purchase_history` | `status === 'completed'` for `user_id` + `item_id` + `item_type` (+ `license_type` for beats) |
| Pending payment | `purchase_history.status === 'pending'` | **Deny** download (`PAYMENT_CONFIRMATION_REQUIRED`) |
| Refund / cancel / fail | `status IN ('refunded','cancelled','failed')` | **Deny** (`ENTITLEMENT_REVOKED`) |
| User identity | Session via `requireAuthenticatedSalesUser` / `resolveStrictRequestUserId` | Client `userId` never alone authorizes bytes |
| Beat license line | `purchase_history.license_type` | Must match request `licenseType` for beat downloads |
| License PDF rows | `license_records` | Granted **with** completed purchase; **not** used alone for byte delivery (no `revoked` column — refund updates purchase status) |
| Vault mirror | `download_vault` | Populated from completed purchases; download gate reads **`purchase_history`** |
| Storage bytes | `songs.storage_path` (+ beat → `producer_beats` / linked `songs`) | Resolved server-side after entitlement |

**Not entitlement:** catalog `moderation_state`, public playability, cart rows, client `download_url` strings.

**Playback vs download**

| Path | Purpose | Gate |
|------|---------|------|
| `GET /api/audio` | Listening (free/public/owner catalog) | Moderation + owner/admin |
| `GET /api/sales/download` | Sales vault / marketplace purchased files | **Purchase completed** + auth |
| Ringtone tickets | Ringtones only | Unchanged ticket + bucket gates |

---

## 3. Changed files (10R.4)

| File | Change |
|------|--------|
| `lib/sales-download-entitlement.ts` | **New** — entitlement evaluation + trusted storage resolution |
| `lib/sales-download-url.ts` | **New** — `/api/sales/download?…` builders |
| `lib/song-audio-storage-download.ts` | **New** — shared service-role songs download (no public fallback on locked refs) |
| `app/api/sales/download/route.ts` | **New** — purchase-bound download stream |
| `app/api/audio/route.ts` | Uses shared storage helper; **playback guard unchanged** |
| `lib/sales-catalog.ts` | `downloadUrl` → sales download API |
| `lib/catalog-audio-download-client.ts` | `downloadAuthenticatedMediaApiUrl` (sales + legacy `/api/audio`) |
| `app/page.tsx` | Vault + cart sales download URLs |
| `lib/sales-download-entitlement.test.mjs` | **New** |
| `lib/private-media-delivery.test.mjs` | Audio route static checks |
| `lib/producer-beat-private-delivery.test.mjs` | Sales URL expectations |
| `scripts/verify-sales-license-auth.mjs` | Sales download static probes |
| `package.json` | `verify:private-media-delivery` chains sales entitlement test |

---

## 4. Schema limitations (documented, not invented)

- **No** `license_records.revoked` or expiry — entitlement revocation is **`purchase_history.status`** only; manual license delete without purchase update could desync PDF vs bytes (ops risk).
- **Paid** checkout remains **pending** until Stripe fulfillment (`completePendingSalesFromStripeSession`) — downloads correctly blocked until `completed`.
- **Album** sales: no single audio object — route returns `NO_AUDIO` (unchanged product limit).
- **Historical vault rows** with old `/api/audio` URLs: client helper still supports `/api/audio` for playback-style URLs; new checkouts store `/api/sales/download?…`. Re-checkout or vault refresh needed for oldest rows.

---

## 5. Verification

| Command | Result |
|---------|--------|
| `node lib/sales-download-entitlement.test.mjs` | **PASS** |
| `npm run verify:private-media-delivery` | **PASS** |
| `node scripts/verify-sales-license-auth.mjs` | **PASS** |
| `npm run verify:media-download` | **PASS** |
| `npx tsc --noEmit` | **PASS** |
| ESLint (10R.4 `lib/` + new routes) | **0 errors** |

---

## 6. Remaining risks

1. Legacy `download_vault.download_url` values pointing at `/api/audio` until users complete a new free/paid checkout cycle.
2. No automated E2E with real `purchase_history` rows in this phase (unit + static verifiers only).
3. Deploy gap: Production still without 10R–10R.4.

---

## 7. Safety attestation

**No** commit, push, deploy, DB writes, Storage ops, migrations, or env changes.