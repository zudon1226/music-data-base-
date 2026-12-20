# Phase 10S.41 — iPhone 9D hardware acceptance record

**As of:** 2026-12-17  
**Environment:** Production `https://www.digitalmusicdatabase.com`  
**Device context:** Physical **iPhone**, **Safari** only  
**Prior partial intake:** [10S.40](./phase-10s40-iphone-9d-evidence-reconciliation.md)  
**Boundaries:** Evidence descriptions only — no IMEI/serial/account secrets in git; screenshots held **outside** repository.

---

## 1. Evidence intake (two channels)

### Screenshots (owner channel — not in git)

| Item | What it shows |
|------|----------------|
| Production session (earlier) | Login, **Library**, **Roll Call** (Tenor Saw) |
| In-app playback (earlier) | MDB music player active |
| Post-Safari / Home Screen (earlier) | Audio activity indicator |
| **Files** app (completion) | **`Roll Call.m4a`** under **iCloud Drive**, timestamp **6:48 PM** |

### Owner attestations (text)

| Claim |
|-------|
| M4A was **downloaded from MDB** (Production) |
| Saved file **opened and played in Files**, outside MDB |
| File **still present** after **force-quitting Safari** |

**Not recorded in bundle:** iPhone model, iOS version, Safari version, exact file byte size (optional vs 9C ~787 KB — not required for PASS when Files row + play attested).

---

## 2. Seven-step matrix ([9D](./phase-9d-physical-device-ringtone-acceptance.md) §3)

| Step | Requirement | Result | Evidence basis |
|------|-------------|--------|----------------|
| **1** | Log in — entitled account | **PASS** | Earlier screenshot — Library on Production |
| **2** | Open **Roll Call** | **PASS** | Earlier screenshot — Roll Call in Library |
| **3** | Download (iPhone / M4A path) | **PASS** | Owner attestation — downloaded from MDB; corroborated by Files artifact |
| **4** | Save location (Files) | **PASS** | Screenshot — `Roll Call.m4a`, iCloud Drive, 6:48 PM |
| **5** | Play **saved file** outside MDB | **PASS** | Owner attestation — played in Files |
| **6** | Persistence after leaving Safari | **PASS** | Owner attestation — present after force-quit Safari |
| **7** | Record evidence | **PASS** | This audit + screenshots outside git |

**Video playback:** **NOT_APPLICABLE** (Production has no videos; owner noted earlier).

---

## 3. Filled §4.2 record

```text
=== MDB Phase 9D — iPhone only ===
Test run timestamp: 2026-12-17 (Files screenshot 6:48 PM local)
Device model: (not recorded in audit bundle)
iOS version: (not recorded in audit bundle)
Safari version: (not recorded in audit bundle)

Ringtone title: Roll Call
Download step: PASS (owner attestation; Files artifact)
Save location (Files / other): PASS — Roll Call.m4a, iCloud Drive (screenshot)
External playback: PASS (owner attestation — Files, outside MDB)
Post-app persistence: PASS (owner attestation — after force-quit Safari)

Overall iPhone 9D: PASS
```

---

## 4. P0-3 verdict

| Scope | Verdict |
|-------|---------|
| **iPhone 9D (P0-3)** | **PASS** |
| **Android public release (all P0)** | **No** — P0-5 and other gates remain |

---

## 5. Static verification (repo — not handset)

| Command | Exit |
|---------|------|
| `node scripts/verify-iphone-click-to-download.mjs` | **0** |
| `node scripts/verify-iphone-safari-ticket-download.mjs` | **0** (process exit; script prints `IPHONE_SAFARI_TICKET_DOWNLOAD_FAILS=1` on one legacy row — not handset) |

---

*End Phase 10S.41 iPhone 9D record.*