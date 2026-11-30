# Production ringtone source upload failure — root cause & fix

**Incident:** My Ringtones → Upload Source → `Failed` on www with `10 ROLL CALL- TENOR SAW.mp3`  
**Date:** 2026-11-30

## Root cause

| Layer | Finding |
|-------|---------|
| **Failed request** | `POST https://www.digitalmusicdatabase.com/api/ringtones/upload-source` |
| **HTTP** | **403** |
| **Body** | `You must accept the current Creator / Upload Agreement…` |
| **DB** | `legal_acceptances` has **no** `creator_upload` row for platform owner `zudon1226@gmail.com` (`user_id` `33564e29…`) |
| **Pipeline after legal** | Same bucket/path/storage path works for an artist with legal (`tionianae@…` → prepare **200**, storage upload **OK**, `source-url` **200**) |

Not a staging/production catalog split, missing `ringtone-source` bucket, or RLS regression. Bucket present (`private`, 50MB limit).

## UI gap

`RingtoneCreatorWorkspace` showed generic **Failed** (`ringtones.failed`) while the API returned a legal denial. Non-owner creators still require `creator_upload` acceptance; platform owner account predates that flow.

## Fix (`4f4455f`)

1. **`requireCurrentCreatorUploadAgreement`** — `isPlatformOwnerUserId` bypass (server), no RLS weakening.
2. **`platformOwnerAccount`** prop — client legal gate aligned so Upload Source file input is enabled for owner.
3. **Duration probe** — use signed `source-url` for `Audio()` metadata instead of `blob:` URLs (Safari/iOS hardening).
4. **Legal 403 recovery** — reset `creatorUploadLegalReady` so `CreatorUploadAgreementPanel` appears for creators missing acceptance.

## Retry safety

Each prepare issues a **new** `{uuid}-source.mp3` path (`upsert: false`). Failed legal responses create **no** storage objects. Retries do not duplicate ringtone DB rows until draft save.

## Regression

`node scripts/verify-ringtone-upload-source-legal.mjs` — all PASS.

## Post-deploy verification

Re-run `scripts/probe-production-ringtone-source-upload.mjs` — owner prepare should be **200** (evidence in `tmp/`, gitignored).

Beta locks unchanged (`publicBetaPaidPurchaseLocked`, checkout disabled).