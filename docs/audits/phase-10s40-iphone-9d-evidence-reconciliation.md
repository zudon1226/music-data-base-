# Phase 10S.40 — iPhone 9D evidence reconciliation (P0-3)

**Environment:** Production `https://www.digitalmusicdatabase.com`  
**Authority:** [phase-9d](./phase-9d-physical-device-ringtone-acceptance.md) §3, §4.2 · [10S.29 §4](./phase-10s29-release-gate-progress.md)  
**Android P0-2:** **PASS** [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) — does not substitute for iPhone.

**Video on Production:** Owner notes **no videos** — **NOT_APPLICABLE** to ringtone 9D matrix (orthogonal per 9D §6).

---

## 1. Required checks (iPhone D2 / P0-3)

Per **§3 seven-step matrix** (ringtone **download**, not general streaming):

| Step | Requirement |
|------|-------------|
| **1** | Log in — entitled Production account |
| **2** | Open authorized ringtone (**Roll Call**) — download affordance |
| **3** | **Download** via product flow (iPhone / M4A path) |
| **4** | **Save location** — Files (or documented save sheet) |
| **5** | **Play saved file outside MDB** (OS player / Files, not only in-app web player) |
| **6** | **Persistence** — saved file still present after leaving Safari (file-level, not background audio alone) |
| **7** | Evidence record — template §4.2 + artifacts outside git |

**10S.29 supplement:** `Roll Call.m4a` in **Files**, ~787 KB scale (9C order of magnitude).

---

## 2. Owner evidence supplied (2026-12-17)

| Claim | Notes |
|-------|--------|
| Production opens in **iPhone Safari** | Site load |
| **Library** loads | Session / entitled library |
| **Roll Call** (Tenor Saw) in Library | Catalog row |
| **Music player** active playback | In-product player |
| Playback **after leaving Safari** | Background / continuity |
| **Home Screen** screenshot — audio activity | OS/media indicator |
| **No videos** on Production | N/A for video gates only |

**Not stated:** Download for iPhone tap, Files app, `Roll Call.m4a` filename/size, playback from **saved file** outside MDB.

---

## 3. Mapping

| Step | Verdict | Basis |
|------|---------|--------|
| **1** Log in | **PASS** | Library loaded on Production |
| **2** Open Roll Call | **PASS** | Roll Call visible in Library |
| **3** Download product flow | **NOT_VERIFIED** | No download step described |
| **4** Save location (Files) | **NOT_VERIFIED** | No Files / M4A confirmation |
| **5** Play **saved file** outside MDB | **NOT_VERIFIED** | Player + post-Safari audio ≠ documented save + external file play |
| **6** File persistence | **NOT_VERIFIED** | Background playback attested; **file** persistence not attested |
| **7** Evidence record | **NOT_VERIFIED** | §4.2 template incomplete; screenshots out of band (acceptable) but matrix gaps remain |
| Video playback | **NOT_APPLICABLE** | Owner: no Production videos |

---

## 4. Genuinely missing (do not re-run completed steps)

Owner need **only** complete:

1. **Download for iPhone** on **Roll Call** (marketplace or purchased flow — M4A).  
2. Confirm in **Files** app: **`Roll Call.m4a`** (approximate size per 9C).  
3. Play that **file** from Files (or Music) **outside** MDB Safari session.  
4. Force-quit Safari; confirm **file still in Files** (not only that audio was playing earlier).

No need to repeat: Safari sign-in, Library load, or locating Roll Call in Library.

---

## 5. P0-3 verdict (superseded by 10S.41)

| Question | Answer |
|----------|--------|
| 10S.40 status | **NOT_VERIFIED** (partial) |
| **Closed in** | [10S.41](./phase-10s41-iphone-9d-hardware-acceptance-record.md) — **PASS** |

In-app/streaming playback does **not** satisfy Phase **9D** P0-3, which matches Android **download → Files → external play → file persistence** [§3](./phase-9d-physical-device-ringtone-acceptance.md).

---

## 6. Static checks (repo, 10S.40)

| Command | Exit |
|---------|------|
| `node scripts/verify-iphone-safari-ticket-download.mjs` | **0** |
| `node scripts/verify-iphone-click-to-download.mjs` | **0** |

(Code-path hygiene only — **not** handset evidence.)

---

*End Phase 10S.40.*