# Phase 10S.36 — Google Play execution package (P0-5)

**Package:** `com.digitalmusicdatabase.app` · **versionName** `1.0.0` · **versionCode** `1`  
**Web shell:** Capacitor loads `https://www.digitalmusicdatabase.com`  
**Repo checks (passing):** `node scripts/verify-play-console-repo-readiness.mjs`, `node scripts/verify-google-play-trust-features.mjs`

**Agent boundary:** No upload keys, keystores, Console API, or submission.

---

## A. Repository complete vs Console remaining

| Area | Repo (Cursor) | Owner / Console |
|------|---------------|-----------------|
| Application ID, SDK levels, Capacitor URL | **Done** | Confirm app record matches ID |
| Legal slugs (`privacy`, `terms`) | **Done** | Paste URLs in Store + Data Safety |
| Trust features (deletion, block, hidden, reports) | **Done** | Disclose in Data Safety |
| Release `signingConfigs` / committed keystore | **Intentionally absent** | Play App Signing + upload key |
| Signed AAB artifact | **Not in repo** | Build + upload |
| Listing copy, graphics, screenshots | **Not in repo** | Create + upload |
| Tracks, testers, production rollout | N/A | Configure |
| Data Safety, IARC, audience questionnaires | N/A | Submit in Console |

---

## B. Play App Signing and upload key (owner)

1. Open [Google Play Console](https://play.google.com/console) → create app **Music Data Base** if missing.
2. **Setup → App signing:** enroll in **Play App Signing** (Google-managed app signing key).
3. On your **secure machine only:** create upload keystore (e.g. Android Studio → Generate signed bundle → new keystore).  
   - **Never** commit keystore, passwords, or `storeFile` paths to git.  
   - Register **upload certificate** (public) in Console per Google instructions.
4. Optional local Gradle wiring (owner machine): environment or `local.properties` references — **names only** in docs; secrets stay local.

**Verification:** Console shows “App signing by Google Play” and upload key registered.

---

## C. AAB build and signing

| Step | Action |
|------|--------|
| 1 | `npm run build` (or project release build) so Capacitor `www` is current **before** native build when shipping web changes. |
| 2 | `npx cap sync android` |
| 3 | Android Studio: **Build → Generate Signed Bundle / APK → Android App Bundle** (release). |
| 4 | Confirm **versionCode** / **versionName** match [`android/app/build.gradle`](../../android/app/build.gradle) unless intentionally bumped for ship. |
| 5 | **bundletool** or Play pre-launch report (optional): install internal track build on test device. |

**Pre-submission:** AAB uploads without signing errors; internal track install opens Production URL in WebView; login + ringtone browse smoke test.

---

## D. Store listing and assets

| Asset | Spec | Owner action |
|-------|------|----------------|
| Title / short & full description | Play limits | Write; accurate beta payment posture |
| App icon 512×512 | PNG | Export from brand; upload |
| Feature graphic | 1024×500 | **Not in repo** — create |
| Phone screenshots | Min sets per policy | Capture from Production (PWA or Capacitor) |
| Privacy policy | `https://www.digitalmusicdatabase.com/legal/privacy` | Enter in Store listing |
| Terms | `https://www.digitalmusicdatabase.com/legal/terms` | Link where required |

**Cursor cannot:** upload graphics or publish listing text in Console.

---

## E. Declarations

| Form | Content guidance |
|------|------------------|
| **Data Safety** | Account, UGC (music/video), purchases (declare beta locks accurately), deletion URL, block/hide features |
| **Content rating (IARC)** | Music/video UGC; complete questionnaire honestly |
| **Target audience / Ads / News** | Complete per product (no ads unless true) |
| **App access** | Login required; provide **test account instructions** in Console (credentials **not** in git) |

Worksheet row map: [10S.29](./phase-10s29-play-console-owner-worksheet.md).

---

## F. Testing tracks and review

1. **Internal testing** — upload first AAB; add owner + trusted testers.  
2. **Closed testing** (optional) — wider hardware matrix.  
3. **Production** — **hold** until **P0-1–P0-5** PASS on master audit.  
4. Reviewer notes: Production URL, test account path, ringtone download is core acceptance path.

---

## G. Final pre-submission checklist (owner)

- [ ] `verify-play-console-repo-readiness.mjs` exit **0** on ship branch  
- [ ] `verify-google-play-trust-features.mjs` exit **0**  
- [ ] P0-2 Android 9D evidence on file ([10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md))  
- [ ] P0-3 iPhone 9D PASS (when required for simultaneous ship)  
- [ ] P0-4 SHA verifier exit **0**  
- [ ] Worksheet **B** column filled ([10S.29](./phase-10s29-play-console-owner-worksheet.md))  
- [ ] Data Safety + content rating **submitted**  
- [ ] Internal track smoke: sign-in, browse, ringtone (no paid checkout unless owner-enabled)  
- [ ] Beta locks documented in listing match Production env  

**P0-5 PASS criteria:** Play Console enrollment + signing + listing + policy declarations **verified by owner**; production rollout still gated on P0 matrix.

---

*End Google Play execution package (10S.36).*