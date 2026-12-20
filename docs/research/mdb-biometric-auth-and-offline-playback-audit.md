# MDB product expansion audit — biometric login and offline music playback

**Date:** 2026-12-14  
**Scope:** Architecture and implementation audit only (no code changes, no Phase 8W hotfix changes).  
**Repository:** `music-data-base-/`  
**App ID:** `com.digitalmusicdatabase.app` (Capacitor 8.5.2)

---

## Executive summary

| Feature | Current maturity | Primary gap |
|---------|------------------|-------------|
| **A — Biometric session unlock** | **Not started** (web Supabase auth only) | No native biometric/Keychain/Keystore plugins; session tokens in WebView `localStorage` |
| **B — Offline music playback** | **Partial** (server-authorized download + vault metadata) | Downloads are **browser file exports**, not app-private persistent audio; player uses **streaming URLs**; Capacitor shell loads **remote production web** (network required for UI) |

**Recommended first implementation phase:** **Biometric optional unlock (Feature A)** on Capacitor iOS/Android, built as a thin native bridge + secure credential wrapper **without** changing Supabase’s primary login flow. **Defer full offline library (Feature B)** until product chooses **bundled vs remote** Capacitor shell strategy—remote `server.url` blocks offline app load entirely.

---

## 1. Current implementation inventory (exact paths)

### 1.1 Authentication and session

| Area | Paths | Role |
|------|--------|------|
| Supabase browser client | `lib/supabase-auth-client.ts` | Single desktop/browser GoTrue client; project selection via `resolveBrowserSupabaseProjectSelection()` |
| Session persistence adapter | `lib/supabase-auth-storage.ts` | `createSupabaseAuthStorage()` → **`window.localStorage`** |
| Session helpers | `lib/auth-session.ts` | `readStoredAuthSession()`, `clearSupabaseAuthStorage()`, `logoutAndClearAuth()` |
| Auth storage key | `lib/supabase-config.ts` (committed tree) / `resolveSupabaseAuthStorageKey` | `sb-<project-ref>-auth-token` pattern |
| Login credential DOM helper (WIP, not in RC) | `lib/auth-login-credentials.ts` | Submit-time email/password from DOM/FormData |
| Preview staging UX copy (WIP) | `lib/auth-preview-staging-notice.ts` | Staging login hints |
| Server session / API auth | `lib/request-auth.ts`, `lib/client-api-auth.ts` | Bearer tokens on API routes |
| Account recovery / delete | `app/api/account/delete/route.ts`, `components/account-delete-panel.tsx` (via profile) | Password-backed account flows on web |
| Main auth UI | `app/page.tsx` | Login/signup, session state, profile gates |

### 1.2 Capacitor native shell

| Area | Paths | Role |
|------|--------|------|
| Config | `capacitor.config.ts` | `server.url: https://www.digitalmusicdatabase.com` — **remote WebView**, `webDir: www` not used at runtime |
| iOS project | `ios/App/App.xcodeproj`, `ios/App/App/Info.plist`, `ios/App/App/AppDelegate.swift`, `ios/App/App/SceneDelegate.swift` | Capacitor 8 SPM; **no** `NSFaceIDUsageDescription`, **no** `UIBackgroundModes` audio |
| Android project | `android/app/src/main/AndroidManifest.xml`, `android/app/src/main/java/com/digitalmusicdatabase/app/MainActivity.java` | `INTERNET` only; FileProvider for shares |
| Plugins installed | `package.json` | **`@capacitor/core`**, **`ios`**, **`android`**, **`cli`** only — **no** Preferences, Filesystem, Biometric |
| PWA vs native | `components/pwa/register-service-worker.tsx` | Service worker **skipped** when `Capacitor.isNativePlatform()` |
| Native detection | `lib/blob-download.ts` | Uses `Capacitor.isNativePlatform()` for Android download fallback |
| Verify scripts | `scripts/verify-capacitor-ios-foundation.mjs`, `scripts/verify-capacitor-android-foundation.mjs` | Static readiness checks |
| Docs | `docs/android-capacitor-wrapper.md`, `docs/mobile-store-beta-readiness.md` | Remote shell, background audio gap documented |

### 1.3 Music download (today)

| Area | Paths | Role |
|------|--------|------|
| Client download trigger | `lib/media-download-client.ts` | `POST /api/songs/{id}/download` or video; **`fetch` → `blob` → `<a download>`** |
| Server song download | `app/api/songs/[id]/download/route.ts` | Entitlement + stream attachment; records vault event |
| Server video download | `app/api/videos/[id]/download/route.ts` | Same pattern for video |
| Download authorization | `lib/media-download-auth.ts` | Premium Listener / owner / admin; `recordMediaDownloadEvent()` |
| Premium entitlement | `lib/billing/listener-download-access.ts` | Active paid **Premium Listener** only |
| Filename / MIME | `lib/media-download-filename.ts` | Content-Disposition, extensions |
| Vault API | `app/api/media-downloads/route.ts` | Lists `media_downloads` rows (`delivery_status = 'delivered'`) |
| DB migration | `supabase/migrations/202607200002_media_listener_downloads.sql` | `media_downloads` table |
| UI vault | `app/page.tsx` | `downloadVault`, `mediaDownloadVault`, `zml_download_vault` localStorage, Profile/Download Vault UI |
| Verify | `scripts/verify-paid-listener-media-download.mjs`, `scripts/verify-download-vault-sync.mjs` | Paid download + vault behavior |
| Ringtone download (separate product) | `app/api/ringtones/[id]/download/route.ts`, `lib/blob-download.ts` | Personal/marketplace ringtone files — **not** catalog offline library |

### 1.4 Playback, queue, library, position

| Area | Paths | Role |
|------|--------|------|
| Global player | `app/page.tsx` | `HTMLAudioElement` ref, `audio.src = audioUrl` (network URL) |
| Queue model | `lib/desktop-media-queue.ts` | Normalize song/video queue items, `playableUrl` from Supabase/storage |
| Queue hook | `lib/use-desktop-media-queue.ts` | Persist queue to **`localStorage`** `music-data-base:media-queue:{userId}` |
| Autoplay policy | `lib/player-autoplay.ts` | Desktop autoplay helpers |
| Library cache | `lib/library-storage.ts` | Saved song/video/album **IDs** in `zml_library` (not audio bytes) |
| Recently played API | `app/api/recently-played/route.ts` | `playback_position_seconds`, sync when online |
| Recent/local state | `app/page.tsx` | `STORAGE_KEYS.recent` (`zml_recently_played`), merge with remote |
| Playlists | `app/page.tsx` | `zml_playlists`, `zml_active_playlist` localStorage + server sync patterns |
| Video playback policy | `lib/canonical-video.ts`, signed playback RC | Video streaming — out of offline-music scope unless product expands |

### 1.5 Entitlements and monetization (unchanged locks)

| Area | Paths |
|------|--------|
| Beta checkout locks | `lib/public-beta-subscription-checkout.ts`, `lib/public-beta-ringtone-purchase.ts`, etc. |
| Stripe safety | `lib/billing/stripe-safety.ts` |
| Creator billing | `lib/billing/creator-access.ts`, `lib/billing/subscription-service.ts` |

---

## 2. Existing vs missing functionality

### Feature A — Biometric authentication

| Requirement | Existing | Missing |
|-------------|----------|---------|
| Normal MDB account login first | **Yes** — Supabase email/password (and flows in `app/page.tsx`) | — |
| Optional biometric unlock | **No** | Native BiometricPrompt / LocalAuthentication bridge |
| OS biometric APIs only | **No native code** | iOS `LocalAuthentication`, Android `BiometricPrompt` |
| No biometric data to server | N/A (not implemented) | Policy + implementation review gate |
| Keychain / Keystore for secrets | **No** — JWT in WebView `localStorage` | Secure storage for refresh token or app unlock secret |
| Password recovery fallback | **Yes** (web Supabase recovery) | Must remain primary when biometrics fail/revoked |
| Revoked biometrics / device change | **No** | Detect `biometryNotAvailable`, `biometryLockout`, re-prompt full login |
| Not for payments/payouts | **Yes** (checkout locks separate) | Explicit guard: biometrics only reopens session, never Stripe/payout actions |

### Feature B — Offline music playback

| Requirement | Existing | Missing |
|-------------|----------|---------|
| Download while online | **Partial** — authorized **stream-to-browser-file** | Writes to **Downloads** folder, not app-private library |
| Downloaded Music library | **Partial** — vault **metadata** (`media_downloads`, UI lists) | **No** local file URI, size, checksum, or playable path |
| Play without network | **No** for catalog music | Player always sets remote `audioUrl` |
| Album / playlist download | **No** dedicated batch offline pipeline | Only per-track download API + purchase vault for packages |
| Queue / shuffle / repeat offline | **Queue in localStorage** only | Queue items still point at remote URLs |
| Playback position | **Yes** when online (`recently-played` API + localStorage) | Offline persist + sync conflict rules |
| Integrity / incomplete downloads | **No** | Server marks `delivered` when **stream completes to client**, not when file verified on disk |
| Interrupted download retry | **No** | User must re-click download |
| Storage usage / delete controls | **No** for bytes on device | Vault delete UI is metadata/history oriented |
| Unavailable offline UX | **No** | No “download required” badges tied to local index |
| Licensing / subscription | **Premium Listener gate on download API** | **No** offline expiration / revalidation policy implemented |

**Structural blocker:** `capacitor.config.ts` **`server.url`** points at production HTTPS. The native app **does not load bundled `www`**; with no network the WebView has **no UI**. Offline music requires either (a) **bundled shell + API caching strategy**, or (b) **native offline layer** that can play local files without loading the remote SPA.

---

## 3. Recommended architecture

### 3.1 Feature A — Biometric session unlock (single system)

```
┌─────────────────────────────────────────────────────────┐
│  Capacitor WebView (existing Supabase login UI)         │
│  - First login: email/password → Supabase session       │
└───────────────────────────┬─────────────────────────────┘
                            │ opt-in
┌───────────────────────────▼─────────────────────────────┐
│  Native Biometric Gate (new thin plugin / module)       │
│  iOS: LAContext.evaluatePolicy                          │
│  Android: BiometricPrompt + CryptoObject (if needed)    │
└───────────────────────────┬─────────────────────────────┘
                            │ unlock
┌───────────────────────────▼─────────────────────────────┐
│  Secure Storage (new)                                   │
│  iOS: Keychain (kSecAttrAccessibleWhenUnlockedThisDevice│
│  Android: EncryptedSharedPreferences / Keystore         │
│  Stores: refresh token OR app-level "session unlock"     │
│  secret wrapping Supabase session blob — never biometrics│
└─────────────────────────────────────────────────────────┘
```

**Principles:**

- Biometrics **gate access** to already-issued Supabase **refresh material** stored locally—same trust as “remember me,” stronger device binding.
- **Do not** add a second parallel auth system; extend `lib/auth-session.ts` / native adapter behind `Capacitor.isNativePlatform()` only.
- **Financial actions** continue to require full session + existing server-side checks (and beta locks).

### 3.2 Feature B — Offline music (extend download system, do not duplicate)

```
┌──────────────────┐     ┌─────────────────────┐     ┌────────────────────┐
│ Download Manager │────▶│ App-private storage │────▶│ Local metadata DB   │
│ (native preferred)│     │ Filesystem/Directory  │     │ (SQLite or IndexedDB) │
└────────┬─────────┘     └─────────────────────┘     └──────────┬─────────┘
         │ authorized POST                                       │
         ▼                                                       ▼
┌──────────────────┐                                  ┌────────────────────┐
│ Existing APIs     │                                  │ Player source picker │
│ /api/songs/.../download │                            │ file:// or Capacitor │
└──────────────────┘                                  │ URI when offline     │
                                                        └────────────────────┘
```

- **Reuse** `authorizeMediaDownload` and download routes for **bytes source** and entitlement.
- **Extend** `media_downloads` (or add `offline_audio_assets` table) with `local_path`, `sha256`, `bytes`, `state: pending|complete|failed`, `entitlement_expires_at`.
- **Player change:** in `app/page.tsx` / small `lib/offline-audio-source.ts`, resolve `audio.src` to local file when `OfflineIndex.has(songId)` and file verified.
- **Do not** rely on `triggerBrowserFileDownload` for offline library—that path targets OS Downloads, not private app storage.

---

## 4. iOS vs Android differences

| Topic | iOS | Android |
|-------|-----|---------|
| Biometric API | Local Authentication (Face ID / Touch ID) | `BiometricPrompt` (fingerprint / face) |
| Permission strings | `NSFaceIDUsageDescription` required | `USE_BIOMETRIC` / `USE_FINGERPRINT` (API level dependent) |
| Secure storage | Keychain Services | Android Keystore + EncryptedSharedPreferences |
| Background audio | `UIBackgroundModes` + `audio`; **not** in `Info.plist` today | Foreground service + MediaSession — **documented gap** in `docs/android-capacitor-wrapper.md` |
| File storage | `Library/Application Support` or Capacitor Filesystem `Directory.Data` | `getFilesDir()` / scoped storage |
| Offline shell | Remote WebView — **same network dependency** | Same |
| Download UX | Safari/WebView save vs native Filesystem | `blob-download` Android `window.open` fallback |

---

## 5. Security and privacy requirements

### Biometric (mandatory product rules)

1. **No biometric templates** leave the Secure Enclave / TEE; app receives only success/failure.
2. **No transmission** of biometric data to MDB or Supabase.
3. Store only **session/refresh secrets** or wrapped session JSON in Keychain/Keystore—**never** plaintext password.
4. **Fallback:** password login + Supabase recovery; disable biometrics on repeated failure.
5. **Invalidate** stored unlock secret on: logout, password change, `signOut` everywhere, refresh token rotation failure, app reinstall.
6. **Exclude** payout, subscription checkout, and payment confirmation from biometric-only shortcuts (server auth unchanged).

### Offline storage

1. App-private directory; **no** world-readable paths.
2. Encrypt at rest if storing DRM-sensitive bytes (policy decision; at minimum OS sandbox).
3. Bind offline files to **`user_id`**; wipe on logout / account delete (`/api/account/delete` should trigger local purge hook).
4. Integrity: SHA-256 verify after download; **no play** until `complete`.

---

## 6. Licensing and entitlement considerations

| Content type | Current server rule | Offline policy (must be designed — **do not invent permanent rights**) |
|--------------|---------------------|------------------------------------------------------------------------|
| Premium Listener download | `evaluatePremiumListenerDownloadAccess` — active paid plan | Offline play should require **periodic revalidation** (e.g. on app launch when online, or expiry timestamp from server) |
| Owner / admin download | Allowed via `authorizeMediaDownload` | Offline for owned content may be broader but still subject to moderation/takedown |
| Purchased packages | `downloadVault` purchase rows + file URLs | Separate from `media_downloads`; offline may need purchase receipt sync |
| Subscription lapse | Download API blocked when not active | **Local files must become unplayable** when subscription ends (delete or encrypt with revoked key) |
| Takedown / moderation | Catalog visibility rules on stream | Offline index must honor **revocation** when online |

**Document for legal/product:** offline cache is **leased listening**, not ownership, unless tied to a **purchase** entitlement with explicit perpetual terms.

---

## 7. Dependencies and plugin requirements (not installed)

| Plugin / capability | Purpose | Notes |
|--------------------|---------|--------|
| `@capacitor/preferences` or secure storage plugin | Small flags (biometric opt-in) | Prefer Keychain/Keystore plugin for secrets |
| `@capacitor/filesystem` | App-private audio files | Directory.Data, URI playback |
| `@capacitor-community/biometric-auth` **or** `@capgo/capacitor-native-biometric` **or** custom native module | Biometric prompt | Evaluate maintenance for Capacitor 8 |
| `@capacitor/app` | App state / resume re-lock | Optional |
| `@capacitor-community/media` / native audio session | Background playback | Needed for offline + lock screen (both platforms) |
| SQLite (`@capacitor-community/sqlite`) **or** IndexedDB (web) | Offline metadata index | Native offline strongly favors SQLite |

**No plugins installed today** beyond core Capacitor (`package.json`).

---

## 8. Testing plan

### Biometric

| Test | Environment |
|------|-------------|
| First login password-only | iOS simulator (limited biometrics), physical iPhone, Android emulator + device |
| Enable / disable biometric unlock | Settings UI |
| Face ID / Touch ID success → session restored | Device |
| Biometric cancel → remain logged out | Device |
| Enroll change / revoke biometrics → force password | Device settings |
| Logout clears secure storage | Device |
| Attempt payout/subscribe with biometric-only session | Must still respect server + beta locks |

### Offline music

| Test | Environment |
|------|-------------|
| Download completes → file exists in app storage | Device |
| Airplane mode → play downloaded track | Device |
| Airplane mode → stream track fails with clear UX | Device |
| Partial download → not listed as playable | Simulated interrupt |
| SHA mismatch → quarantine | Corrupt file injection |
| Subscription end (test account) → offline deny | Staging + clock |
| Queue of only offline tracks | Device |
| Background playback | Device (after native audio session) |
| Storage delete frees space | Device |

**Automated:** extend `scripts/verify-paid-listener-media-download.mjs` for API; add `scripts/verify-offline-index.mjs` (unit) when metadata layer exists. Device tests remain manual / Appium later.

---

## 9. Phased implementation sequence

### Phase 1 — Biometric unlock (recommended first)

1. Product + privacy copy (`NSFaceIDUsageDescription`, Play Data Safety).
2. Select and integrate **one** biometric + secure storage plugin (Capacitor 8 compatible).
3. Native module: unlock → read Keychain/Keystore → inject session into existing Supabase client storage adapter (native branch only).
4. Settings: opt-in, opt-out, “use password instead.”
5. Wire logout / password change to wipe secure storage.
6. **`verify:capacitor-*`** extend checks for new permissions (no secrets).

**Complexity:** **Medium** (4–8 engineering weeks with device QA).

### Phase 2 — Offline foundation (depends on shell strategy)

1. **Decision:** bundled `webDir` vs remote `server.url` for offline-capable shell (or hybrid: minimal bundled bootstrap).
2. Download manager using existing `POST .../download` stream → **Filesystem** write with progress.
3. Local metadata DB + states (`pending`/`complete`/`failed`).
4. Player resolver: local URI vs stream URL.
5. Downloaded Music UI (reuse vault branding; bind to local index).
6. Entitlement revalidation job on connectivity restore.

**Complexity:** **Large** (8–16+ weeks): storage, player, sync, licensing, background audio.

### Phase 3 — Album/playlist batch + polish

- Batch jobs, storage quota UI, sync conflicts, playlist offline mirrors.

### Parallel constraint

- **Phase 8W / video-security RC** remains independent; this expansion must not fork auth or download authorization logic.

---

## 10. Risks, blockers, and complexity

| Risk | Severity | Mitigation |
|------|----------|------------|
| Remote Capacitor `server.url` | **Critical** for offline UI | Bundled shell or native player shell for offline mode |
| Session in `localStorage` (XSS/theft) | High | Biometric phase should migrate native secrets to Keychain/Keystore |
| `delivery_status` ≠ local file complete | High | New client-side completion + checksum |
| Premium Listener offline without expiry | Legal / product | Server-issued lease + periodic check |
| Background audio missing | High for product parity | Native audio session phase (documented in `docs/android-capacitor-wrapper.md`) |
| `app/page.tsx` monolith | Medium | Introduce `lib/offline-*` and `lib/biometric-*` without layout lock violations |
| Apple review (biometrics) | Medium | Clear usage strings; no mandatory biometrics for login |

**Overall complexity:** Biometric **M**; Offline music **L–XL** given shell + player + entitlement + background audio.

---

## 11. First implementation phase recommendation

**Start with Feature A (biometric optional unlock)** on Capacitor native only:

- Smallest user-visible win, no conflict with existing download authorization.
- Does not require resolving bundled-vs-remote shell first.
- Aligns with store readiness docs already shipping a **remote** web shell.

**Defer Feature B** until stakeholders decide:

1. Whether mobile apps **must** work offline at the **WebView** level (bundled assets), and  
2. What **subscription offline lease** policy legal approves.

---

## 12. Audit boundaries

- No implementation, commits, plugins installed, or Phase 8W file changes.
- No Production access; monetization beta locks preserved.
- No secrets documented in this file.