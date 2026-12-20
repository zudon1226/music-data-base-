# Phase 9D — Physical device ringtone acceptance (preparation)

**Environment:** Production **`https://www.digitalmusicdatabase.com`** only  
**Prepared:** 2026-12-18 (10S.18) · **Android:** **PASS** [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) · **iPhone:** **PASS** [10S.41](./phase-10s41-iphone-9d-hardware-acceptance-record.md)  
**Prior server evidence:** Phase **9C** — entitled Production download streams **PASS** ([public-beta-readiness-master-audit.md](./public-beta-readiness-master-audit.md))  
**Android public release:** **On hold** until this matrix **PASS** on required devices.

**Boundaries:** No new paid purchases; no Production purchase-state mutations; no credential logging in audits.

---

## 1. Prerequisites

| Item | Requirement |
|------|-------------|
| Account | Owner or listener with **existing entitled** ringtone (free acquisition from 9C catalog) |
| Network | Production URL on device browsers (not staging) |
| Beta locks | Paid checkout remains locked per production-first policy |
| Evidence storage | Secure owner channel; **no** JWTs, tickets, or full download URLs in git audits |

---

## 2. Device matrix (minimum)

| # | Platform | Browser / context | Required? |
|---|----------|-------------------|-----------|
| D1 | **Android** | **Chrome** (current stable) | **Yes** (P0) — **PASS** [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) |
| D2 | **iPhone** | **Safari** | **Yes** (P0) — **PASS** [10S.41](./phase-10s41-iphone-9d-hardware-acceptance-record.md) |
| D3 | Android | Capacitor app (if store build available) | Optional until store ship |

---

## 3. Per-device checklist

Repeat for each device **D1**, **D2** (and optional D3).

| Step | Action | Pass criterion |
|------|--------|----------------|
| **1** | Log in to Production with entitled account | Session active; same user as 9C entitlement |
| **2** | Open **authorized ringtone** (known catalog title from 9C; record title only) | Detail/acquire UI shows download affordance |
| **3** | **Download** ringtone via product flow (free/ticket path) | HTTP **200**; file saved or opened per platform |
| **4** | **Save location** | File appears in expected place (Android: Downloads/Files notification; iPhone: Files or save sheet — record which) |
| **5** | **Play** saved file outside app | OS player plays audio without error |
| **6** | **Leave app** / reboot optional | File still present and playable |
| **7** | **Record evidence** | See §4 |

**Fail handling:** Capture status code / error message (no tokens); do not retry paid flows.

### 3.1 Android D1 — executed results (2026-12-17)

Device: **Samsung Galaxy A32 5G (SM-A326U)**. Ringtone: **Roll Call**. Evidence photographs held **outside git** (owner channel).

| Step | Result | Evidence basis |
|------|--------|----------------|
| **1** Log in (entitled account) | **PASS** | Screenshot — Production **Purchased Ringtones** |
| **2** Open **Roll Call** | **PASS** | Screenshot — Roll Call listed |
| **3** Download | **PASS** | Screenshot — Chrome **`Roll Call.mp3`** download |
| **4** Save location | **PASS** | Screenshot — Samsung Files, **~588 KB** |
| **5** Play outside MDB | **PASS** | Screenshot — Samsung Music playback (**ROLL CALL – TENOR SAW**) |
| **6** Persist after leaving Chrome | **PASS** | **Owner attestation** (not screenshot) |
| **7** Record evidence | **PASS** | Photos + [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) |

**Overall Android D1:** **PASS**

---

## 4. Evidence record (per device run)

### 4.1 Android-only template (P0)

Use on the **handset** after [10S.20 §3.2](./phase-10s20-android-hardware-acceptance-and-release-preparation.md). **Do not** paste JWTs, tickets, or full download URLs into git.

```text
=== MDB Phase 9D — Android only ===
Test run timestamp: 2026-12-17 (owner execution)
Device model: Samsung Galaxy A32 5G (SM-A326U)
Android version: (not recorded in audit bundle)
Chrome version: (not recorded in audit bundle)

Ringtone title: Roll Call
Download step: PASS
Save location: Samsung Files — Roll Call.mp3 (~588 KB)
External playback: PASS
After app close — file still present: PASS (owner attestation)

Overall Android 9D: PASS
```

### 4.2 iPhone template (separate P0 — does not satisfy Android)

```text
=== MDB Phase 9D — iPhone only ===
Test run timestamp:
Device model:
iOS version:
Safari version:

Ringtone title: Roll Call
Download step: PASS | FAIL | NOT_PERFORMED
Save location (Files / other):
External playback: PASS | FAIL | NOT_PERFORMED
Post-app persistence: PASS | FAIL | NOT_PERFORMED

Overall iPhone 9D: PASS | FAIL | INCOMPLETE
```

### 4.3 Generic (legacy)

```text
Device model:
OS version:
Browser / app build:
Ringtone catalog title (not storage path):
Download step result: PASS | FAIL | NOT_PERFORMED
Save location confirmed: PASS | FAIL | NOT_PERFORMED
External playback: PASS | FAIL | NOT_PERFORMED
Post-app persistence: PASS | FAIL | NOT_PERFORMED
Notes (no secrets):
```

---

## 4A. Android executable steps (Chrome, Production)

1. Settings → About phone → record model + Android version.  
2. Chrome → `https://www.digitalmusicdatabase.com`.  
3. Sign in with the **9C entitled** account (Roll Call **Already Owned**).  
4. Open **Ringtones** marketplace → **Roll Call**.  
5. Tap **Download for Android**; accept Chrome download prompt.  
6. **Files / Downloads** → confirm `Roll Call.mp3` (~600 KB scale per 9C server stream).  
7. Play file in **non-MDB** app (Files, VLC, etc.).  
8. Close Chrome; confirm file remains; reopen Production and confirm download still available.  
9. Complete **§4.1**; store screenshots outside git.

**Designated ringtone:** **Roll Call** (9C owner `platform_free` entitlement — see [public-beta](./public-beta-readiness-master-audit.md) §6).

---

## 5. Preparation status (10S.18)

| Item | Status |
|------|--------|
| Checklist defined | **Yes** |
| Production server byte delivery (9C) | **PASS** (historical) |
| Android handset execution (D1) | **PASS** [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) |
| iPhone handset execution (D2) | **PASS** [10S.41](./phase-10s41-iphone-9d-hardware-acceptance-record.md) |
| Android runbook (10S.20) | **Yes** |
| Blocks **full** Android public release | **Yes** (P0-3, P0-4, P0-5, etc.) |

---

## 6. Relation to private media (10S.17)

Songs **`public=false`** and **`/api/audio`** **PASS** do **not** satisfy 9D. Video private-bucket work is **orthogonal**.

---

*Android 9D: 10S.24. iPhone 9D: 10S.41.*