# Phase 10S.20 — Android hardware acceptance and release preparation

**Path followed:** **B** (9D handset prep + Android release engineering; **no** Production writes)  
**As of:** 2026-12-17 (UTC-5 session)  
**Production URL:** https://www.digitalmusicdatabase.com  
**Supabase ref:** `aehuszoadgqtbkxsliyy`  
**Boundaries observed:** No Production SQL, migrations, bucket changes, deploy, push, merge, credentials, or signing secrets.

---

## 1. Baseline (repository and WIP)

| Item | Value |
|------|--------|
| Repository | `music-data-base-` (clone) |
| Branch | `fix/phase-10r-private-media-delivery` tracking `origin/fix/phase-10r-private-media-delivery` |
| **Local `HEAD`** | `0f788aaa0a3b175d6ce53926ef55d3a1082f0769` (`0f788aa` — owner verifier commit) |
| **`origin/main`** | `e541e7eb5f447c53bd8a9de50484bb807ae616c0` — merge PR **#27** (private-media branch) |
| Local vs `main` | `HEAD` is **ancestor** of `origin/main`; **2** commits on `main` not in local `HEAD` (merge commits) |
| Worktrees | Single worktree (this clone) |
| WIP | **Preserved** — modified tracked files + extensive untracked audits/scripts/migrations (per `git status`); **not staged** |

**10S.19 “Next phase”:** Path **B** first — execute [9D](./phase-9d-physical-device-ringtone-acceptance.md) on hardware; Paths A/C only with explicit Production authorization.

---

## 2. Production deploy SHA reconciliation

### 2.1 Reported SHA from 10S.19 (GitHub Production environment API)

| Source | SHA | Timestamp |
|--------|-----|-----------|
| GitHub `deployments?environment=Production` (latest) | `653563680d6f79911bd55e6174e109395c3d42e6` | `2026-06-11T06:54:59Z` |
| Commit message | *Simplify upload video route health check* | |

### 2.2 Vercel Production evidence (live domain aliases)

| Field | Value |
|-------|--------|
| Latest Production deployment (CLI `vercel ls`) | `music-data-base-okyjqpkhc-…` — **Ready**, ~**8h** before this audit |
| Deployment id | `dpl_DDvysZUFY2MoeJMRYxVPp7MeMo7t` |
| Created | Thu 2026-12-17 01:43:23 EST |
| Aliases | `https://www.digitalmusicdatabase.com`, `https://digitalmusicdatabase.com`, `music-data-base-git-main-…` |
| `vercel inspect --json` | **No** `git` / `commitSha` field in CLI payload |

### 2.3 Ancestry and parity conclusion

| Question | Verdict | Rationale |
|----------|---------|-----------|
| Is **`6535636` the live build** serving `www` today? | **No** (evidence-based) | Vercel Production deploy **2026-12-17**; GitHub Production deployment record **2026-06-11**; `6535636` is **558** commits **behind** `origin/main` |
| Is local **`0f788aa` verified live**? | **No** | **Do not infer**; Vercel does not expose SHA in inspect JSON; local `HEAD` ≠ `origin/main` tip |
| What likely built the current alias? | **Strong indicator only** | Alias includes `music-data-base-git-main-…`; `origin/main` = **`e541e7e`** (merged private-media PR) — **not** proof without `VERCEL_GIT_COMMIT_SHA` |
| **Production deploy parity (register)** | **NOT_VERIFIED** | Exact commit SHA on live Production **not** captured from Vercel CLI or public `GET /api/launch/status` |

**Operator action (safe):** Read `VERCEL_GIT_COMMIT_SHA` in Vercel dashboard for deployment `dpl_DDvysZUFY2MoeJMRYxVPp7MeMo7t`, or redeploy-tagged probe — **out of scope** for this phase (no deploy).

---

## 3. Phase 9D — Android handset execution support (Path B)

**Status:** **NOT_VERIFIED** — no handset results supplied in this session.

### 3.1 Designated acceptance target (from Phase 9C evidence only)

| Field | Value |
|-------|--------|
| Catalog title | **Roll Call** |
| Ringtone id prefix (audit reference only) | `0219b736…` |
| Entitlement | Owner **`platform_free`** acquisition — **Already Owned** (9C) |
| Prior server stream (Android, Production) | **602 613 B** `Roll Call.mp3` — **PASS** (9C; **not** a substitute for 9D) |

Use the **same entitled Production account** as 9C. **Do not** run paid checkout.

### 3.2 Android-only executable procedure (Chrome on physical device)

1. **Record device identity**  
   - Settings → About phone → note **Model** and **Android version** (and security patch if shown).  
   - Browser: **Chrome** (latest stable from Play Store).

2. **Open Production**  
   - Navigate to `https://www.digitalmusicdatabase.com` (confirm lock icon / HTTPS).

3. **Sign in**  
   - Use the **9C entitled test account** (owner listener with Roll Call ownership).  
   - Confirm session (profile/menu visible).

4. **Open ringtone marketplace**  
   - In-app navigation to **Ringtones** / marketplace workspace.  
   - Find **Roll Call** (search or list).  
   - Confirm UI shows entitlement (**Already Owned** or download affordance — not paid purchase).

5. **Download for Android**  
   - Use **Download for Android** (device-specific control in marketplace UI).  
   - Allow download if Chrome prompts.

6. **Confirm save location**  
   - Open **Files** or **Downloads**; locate **`Roll Call.mp3`** (expect ~**600 KB** order-of-magnitude per 9C stream size).  
   - Note **folder path** (e.g. `Download/`) in evidence template.

7. **Play outside MDB**  
   - Open the file with **Files**, **VLC**, or OS media player — audio plays without requiring the MDB tab.

8. **Persistence**  
   - Force-close Chrome (or remove from recents).  
   - Reopen Production URL and sign in again.  
   - Confirm **file still present** in Downloads/Files and **marketplace download** still works.

9. **Record evidence** — complete [§3.3](#33-android-9d-result-template-handset) on the device; store outside git (no JWTs, tickets, or full download URLs in audits).

**Not performed this session:** Steps 1–9 on hardware.

### 3.3 Android 9D result template (handset)

Copy, fill on device, attach screenshots to owner secure channel:

```text
=== MDB Phase 9D — Android only ===
Test run timestamp (local TZ):
Tester initials:
Device model:
Android version:
Chrome version:
Production URL used: https://www.digitalmusicdatabase.com

Ringtone title: Roll Call
Entitlement visible before download (Y/N):
Download step: PASS | FAIL | NOT_PERFORMED
Save location (path): _______________
File name observed: _______________
File size (approx): _______________
External playback: PASS | FAIL | NOT_PERFORMED
After app close — file still present: PASS | FAIL | NOT_PERFORMED
After app close — re-download works: PASS | FAIL | NOT_PERFORMED

Failure notes (no secrets, no tokens):
Screenshots attached (Y/N):

Overall Android 9D: PASS | FAIL | INCOMPLETE
```

**iPhone:** Use separate template in [9D](./phase-9d-physical-device-ringtone-acceptance.md); **iPhone PASS does not satisfy Android P0.**

### 3.4 Tests explicitly not executed

| Item | Status |
|------|--------|
| Physical Android 9D matrix | **NOT_PERFORMED** |
| Physical iPhone 9D | **NOT_PERFORMED** (out of scope for Android acceptance) |
| Capacitor native shell (D3) | **NOT_PERFORMED** |

---

## 4. Android release engineering (repo evidence)

### 4.1 Capacitor / identity

| Item | Value |
|------|--------|
| Config | `capacitor.config.ts` |
| `appId` | `com.digitalmusicdatabase.app` |
| `appName` | Music Data Base |
| Web runtime | Remote `server.url` → `https://www.digitalmusicdatabase.com` |
| `androidScheme` | `https` |
| NPM scripts | `cap:sync:android` → `npx cap sync android`; `verify:capacitor-android` |

### 4.2 Versioning (Gradle)

| Field | Value | File |
|-------|-------|------|
| `applicationId` | `com.digitalmusicdatabase.app` | `android/app/build.gradle` |
| `versionName` | **1.0.0** | same |
| `versionCode` | **1** | same |
| `minSdkVersion` | **24** | `android/variables.gradle` |
| `compileSdk` / `targetSdk` | **36** | same |

### 4.3 Signing and release builds

| Check | Verdict | Evidence |
|-------|---------|----------|
| `signingConfigs` / `storeFile` in `android/app/build.gradle` | **Absent** | Release block has **minify only** |
| Repo release AAB automation | **Absent** | [android-capacitor-wrapper.md](../android-capacitor-wrapper.md) — Play Console / Android Studio |
| Valid upload keystore in repo | **No** (expected) | No secrets requested or read |

**Env var names** for a future signed release (values **never** stored in git): typical Android Gradle — `ANDROID_HOME` or `ANDROID_SDK_ROOT`; signing often `KEYSTORE_PATH`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD` (project does **not** wire these in Gradle today).

### 4.4 Permissions and network security

| Item | Status |
|------|--------|
| `INTERNET` | Declared |
| `USE_BIOMETRIC` | Declared (Capacitor biometric plugin) |
| `RECORD_AUDIO`, `CAMERA`, `POST_NOTIFICATIONS` | **Not** declared (verified by `verify:capacitor-android`) |
| `network_security_config` | **None** (default HTTPS for remote WebView URL) |
| FileProvider | `${applicationId}.fileprovider` for Capacitor file sharing |

### 4.5 Beta / paid-feature locks (code + Production env names)

Documented env **names only** (Production values per 8W.75 owner confirmation where noted):

| Lock | Env var | Code |
|------|---------|------|
| Paid subscription checkout | `NEXT_PUBLIC_PUBLIC_BETA_PAID_SUBSCRIPTION_CHECKOUT_LOCKED` | `lib/public-beta-subscription-checkout.ts` |
| Paid ringtone purchases | `NEXT_PUBLIC_PUBLIC_BETA_PAID_RINGTONE_PURCHASES_LOCKED` | `lib/public-beta-ringtone-purchase.ts` |
| Sponsor checkout | `NEXT_PUBLIC_PUBLIC_BETA_SPONSOR_CHECKOUT_LOCKED` | `lib/public-beta-sponsor-checkout.ts` |
| Paid sales checkout | `NEXT_PUBLIC_PUBLIC_BETA_PAID_SALES_CHECKOUT_LOCKED` | `lib/public-beta-sales-checkout.ts` (default locked if unset) |
| Payout requests | `NEXT_PUBLIC_PUBLIC_BETA_PAYOUT_REQUESTS_LOCKED` | `lib/public-beta-payout-requests.ts` |

**Public release:** remains **beta locks ON** until explicit owner launch policy changes.

### 4.6 Play Console readiness (evidence-based, not submitted)

| Requirement | Status |
|-------------|--------|
| Package name `com.digitalmusicdatabase.app` | **PASS** (Gradle) |
| Privacy policy URL | `https://www.digitalmusicdatabase.com/legal/privacy` |
| Terms | `/legal/terms` |
| Data Safety / content rating / store listing assets | **NOT_VERIFIED** (manual Play Console) |
| Feature graphic 1024×500, screenshots | **Required** — not in repo |
| App signing / AAB upload | **BLOCKED** until keystore + Play App Signing |

---

## 5. Validation commands (this session)

| Command | Exit | Result |
|---------|------|--------|
| `npm run verify:capacitor-android` | **0** | **26/26 PASS** |
| `npm run verify:private-media-delivery` | **0** | All bundled tests **PASS** |
| `npx tsc --noEmit` | **0** | **PASS** |
| `node --test lib/verify-production-video-readonly.test.mjs` | **0** | **PASS** |
| `npm run lint` (full repo) | **1** | **FAIL** — **75** errors, **191** warnings — baseline captured [10S.21](./phase-10s21-eslint-release-hygiene.md); after triage **72** errors remain |

No Production probes beyond read-only `GET /api/launch/status` (ok).

---

## 6. Acceptance register updates (summary)

See [android-public-release-readiness-master-audit.md](./android-public-release-readiness-master-audit.md) (10S.20 refresh).

| Item | Verdict |
|------|---------|
| 9D Android handset | **PASS** [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) |
| Production deploy SHA vs `6535636` / local `0f788aa` | **NOT_VERIFIED** exact SHA; **`6535636` not current live** per Vercel timing |
| Video B5 + `videos.public=false` | **BLOCKED** (authorization + fixture) |
| `202612141200` migration history repair | **Optional** — not a release blocker unless new dependency |
| Owner M1/M2/R1 | **NOT_VERIFIED** (missing tokens / purchase inventory — not asserted as Production **FAIL**) |
| Producer-beat Production fixture | **NOT_VERIFIED** |
| Refund/license R1 | **NOT_VERIFIED** |
| Play signing / listing | **BLOCKED** |

---

## 7. Overall verdict (10S.20)

| Scope | Verdict |
|-------|---------|
| Path B prep (9D procedure + Android template) | **PASS** |
| Handset hardware acceptance | **NOT_VERIFIED** |
| Android public release | **ON HOLD** |
| Phase 10S.20 | **PARTIAL PASS** |

---

## 8. Next phase

| Priority | Action | Gate |
|----------|--------|------|
| **1** | Owner executes **§3.2** on **physical Android**; file **§3.3** | Android P0-2 |
| **2** | Capture **live `VERCEL_GIT_COMMIT_SHA`** for current Production deployment | P0-4 parity |
| **3** | Separate **iPhone 9D** matrix | P0-3 |
| **4** | Path **A** video fixture only with explicit Production authorization | Media security |
| **5** | Play Console assets + signing setup (external) | Store ship |

---

*End of Phase 10S.20.*