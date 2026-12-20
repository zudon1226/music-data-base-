# Phase 10S.29 — Play Console owner completion worksheet

**Package:** `com.digitalmusicdatabase.app`  
**Version name / code:** **1.0.0** / **1**  
**Production web app:** `https://www.digitalmusicdatabase.com` (Capacitor shell loads this URL)

**Legend:** **A** = verified from repository · **B** = verified only in Play Console · **C** = owner action required · **D** = NOT_VERIFIED

**Security:** Do **not** paste passwords, private keys, keystore files, or signing secrets into git or this form. Agent does **not** upload AAB/APK or submit releases.

---

## Worksheet (owner fills Console columns; agent fills A from repo)

| # | Item | A (repo) | B (Console) | C (owner action) | D | Owner notes (no secrets) |
|---|------|----------|-------------|------------------|---|--------------------------|
| 1 | Application ID = `com.digitalmusicdatabase.app` | **Yes** — Gradle + Capacitor | App created with same ID? | Create app if missing | Match not confirmed | |
| 2 | Version **1.0.0** (code **1**) | **Yes** | Console draft version aligned? | Bump before ship if needed | | |
| 3 | **targetSdk 36** / **minSdk 24** | **Yes** — `variables.gradle` | Policy compliance accepted? | Review Play target-API deadlines | | |
| 4 | **Play App Signing** enrolled | N/A | Enrolled? Google-managed key? | Complete enrollment | **D** | |
| 5 | **Upload key** / app signing key configured | No `signingConfigs` in Gradle | Upload key registered in Console? | Generate keystore locally; register **public** cert only in Console | **D** | |
| 6 | Release **signing** wired for local AAB | **No** — release block unsigned | N/A | Optional: local Gradle env (`KEYSTORE_PATH`, `KEY_ALIAS` — names only) | **D** | |
| 7 | Signed **AAB** built | No CI/release script | AAB uploaded to track? | Build signed bundle in Android Studio | **C** | |
| 8 | **Internal** testing track | N/A | Track exists / testers? | Add internal testers | **D** | |
| 9 | **Closed** / open testing | N/A | Track status? | Optional pre-launch | **D** | |
| 10 | **Production** rollout | N/A | Not live until gates pass | Hold until P0 complete | **D** | |
| 11 | Store **title** + short/full description | N/A | Published copy? | Write listing | **C** | |
| 12 | **App icon** (512) | Launcher mipmaps in repo | Uploaded to Console? | Export 512 from brand asset | **C** | |
| 13 | **Feature graphic** 1024×500 | **Not in repo** | Present? | Create + upload | **C** | |
| 14 | **Phone / tablet screenshots** | **Not in repo** | Sets uploaded? | Capture from Production/Capacitor | **C** | |
| 15 | **App access** (login for reviewers) | Product requires login | Instructions in Console? | Provide test account instructions (**no** password in git) | **C** | |
| 16 | **Privacy policy URL** | `https://www.digitalmusicdatabase.com/legal/privacy` | URL entered in Console? | Paste URL in Store + Data Safety | **A** URL; **C** Console entry | |
| 17 | **Terms** | `https://www.digitalmusicdatabase.com/legal/terms` | Linked if required | Console / in-app | **A** URL | |
| 18 | **Data Safety** form | Privacy policy text supports disclosures | Form submitted? | Complete questionnaire (account, UGC, etc.) | **C** | |
| 19 | **Content rating** (IARC) | UGC + music/video product | Certificate obtained? | Complete questionnaire | **C** | |
| 20 | **Target audience** / ads / News app | N/A | Declarations saved? | Complete Play questionnaires | **C** | |
| 21 | **Account deletion** in-app | Profile + API route | Mentioned in Data Safety? | Align Console with product | **A** feature | |
| 22 | Blocked users / hidden content (trust) | APIs + profile panels | Disclose if required | Review Data Safety labels | **A** code | |
| 23 | `google-services.json` (FCM) | **Absent** in clone | Optional for push | Add only if push ship scope | **D** | |
| 24 | Beta payment locks (ringtone/sales) | Documented env lock names | Paid features declared accurately? | Data Safety + listing accuracy | **A** policy | |

---

## Summary counts (10S.29 — before owner fill)

| Class | Count (worksheet rows) |
|-------|------------------------|
| **A** — Repo-verified facts | **8** rows with repo evidence |
| **B** — Console-only verification | **All** Console columns empty until owner checks |
| **C** — Owner action required | **~12** ship blockers |
| **D** — NOT_VERIFIED | Signing, tracks, Console match |

**P0-5 verdict:** **BLOCKED** until **B** items confirmed and **C** actions complete.

---

## Reference

- Capacitor / Gradle: [android-capacitor-wrapper.md](../android-capacitor-wrapper.md), [10S.28](./phase-10s28-android-release-gate-progress.md) §3
- Trust static verify: `node scripts/verify-google-play-trust-features.mjs`

---

*End of Play Console owner worksheet (10S.29).*