# Phase A2 — Offline music foundation (prepared next phase)

**Date:** 2026-12-14  
**Status:** Planning only (follows Phase A1). Aligns with [mdb-biometric-auth-and-offline-playback-audit.md](./mdb-biometric-auth-and-offline-playback-audit.md).

---

## Objective

Move from **browser download exports** to **app-private playable files** with entitlement-aware offline playback, without duplicating download authorization.

## Blockers to resolve first

1. **Capacitor shell strategy** — `server.url` remote WebView cannot load UI offline; choose bundled bootstrap vs. hybrid shell before large player work.
2. **Legal/product** — offline lease duration for Premium Listener vs. purchase-backed files.
3. **Production migration** — optional `offline_audio_assets` or extend `media_downloads` with `local_path`, `sha256`, `state`.

## Proposed technical sequence

| Step | Work |
|------|------|
| A2.1 | Decision doc + env flags for offline dev |
| A2.2 | `@capacitor/filesystem` download manager streaming `POST /api/songs/{id}/download` → `Directory.Data` |
| A2.3 | Local index (`lib/offline-audio-index.ts`) + integrity SHA-256 |
| A2.4 | Player resolver (`lib/offline-audio-source.ts`) in isolated hook — **no** responsive chrome changes |
| A2.5 | Entitlement revalidation on connectivity restore |
| A2.6 | Device QA matrix (airplane mode, partial download, subscription lapse) |

## Dependencies (not installed in A1)

- `@capacitor/filesystem`
- Optional SQLite community plugin for large libraries

## Relationship to A1

Biometric unlock and offline storage are independent; both use native Capacitor bridges. Logout should purge offline index per user (hook in `logoutAndClearAuth` extension in A2).

---

**Next action when starting A2:** Confirm shell strategy with owner, then scaffold `lib/offline-audio-*` behind `MDB_OFFLINE_AUDIO_ENABLED` default off.