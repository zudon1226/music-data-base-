# Phase 10S.17 — Production private-media acceptance consolidation

**Production ref:** `aehuszoadgqtbkxsliyy`  
**Consolidates:** [10S.15](./phase-10s15-production-songs-private-bucket-transition.md), [10S.16](./phase-10s16-production-private-songs-acceptance.md), [10S.10](./phase-10s10-production-video-acceptance-preparation.md)  
**Executed:** 2026-12-17 · **Read-only** Production inspection · **No** mutations, deploy, or commit.

---

## 1. Songs private-storage acceptance (consolidated evidence)

### 1.1 Recorded facts (separate lines — not upgraded without evidence)

| Evidence item | Status | Source |
|---------------|--------|--------|
| **`songs.public = false`** | **Confirmed** | [10S.15](./phase-10s15-production-songs-private-bucket-transition.md); reconfirmed 10S.17 SQL |
| Anon **public** songs Storage **HEAD** denied | **PASS** | [10S.16](./phase-10s16-production-private-songs-acceptance.md) — **400**, `cf-cache-status: DYNAMIC` |
| Anon **direct** songs **HEAD/GET** denied (cache-bust) | **PASS** | 10S.16 — **400**, `DYNAMIC` / `BYPASS` |
| Anon CDN **HIT** returning audio during recorded probes | **Not observed** | 10S.15 §4, 10S.16 §3 |
| Live **`GET /api/audio`** (clear catalog song) | **PASS** — **200**, **3,526,784** bytes, **valid ID3** | 10S.15, 10S.16 |
| **Supabase CLI** privileged `storage cp` on Production | **PASS** — **3,526,784** bytes, **valid ID3** | 10S.16 (operator CLI auth; object path not logged) |
| HTTP **service-role** row in transition verifier | **NOT_VERIFIED** | 10S.16 — local JWT is **synthetic**; **not** classified as Production failure |
| `songs_bucket_select_guard` + migration **`202612171030`** | **Applied** | [10S.12](./phase-10s12-production-songs-storage-guard.md), [10S.13](./phase-10s13-production-migration-history-reconciliation.md) |

### 1.2 Is the HTTP service-role verifier row required for release?

| Question | Assessment |
|----------|------------|
| What does the HTTP row test? | Same Storage **GET** path the **service_role** JWT would use from an operator machine. |
| What is already proven? | **(1)** Deployed app **`/api/audio`** uses server **`storage.download`** on Production ([`lib/song-audio-storage-download.ts`](../../lib/song-audio-storage-download.ts)) — **200** + full byte length + ID3. **(2)** Supabase CLI **`storage cp`** against **`aehuszoadgqtbkxsliyy`** returned identical byte size and ID3 on the catalog object (privileged operator credential, not anon). |
| Production regression? | **No** — synthetic local key only affects the **harness**, not Vercel or Supabase project credentials. |
| **Recommendation** | **CLI privileged download + live `/api/audio` are sufficient** for **catalog songs delivery acceptance** for release gating. The HTTP service-role row is **optional hardening** of the operator script when `MDB_PRODUCTION_SERVICE_ROLE_KEY` is available. |
| **Remaining limitation** | Without a real service JWT in shell, the **npm transition script** cannot emit **PASS** on that one row; entitlement paths (**sales download**), **owner-folder** Storage GET, and **producer-beat** rows remain **NOT_VERIFIED** (see §4). |

### 1.3 Songs acceptance verdict

| Verdict | **PASS** (Production private `songs` bucket + catalog playback) |
|---------|------------------------------------------------------------------|
| Caveat | Optional verifier row + owner/sales/beats probes; CDN monitor if anon **HIT**+audio appears later ([10S.9](./phase-10s9-cdn-cache-and-production-private-media-readiness.md)). |

---

## 2. Video private-storage readiness (read-only, 10S.17)

### 2.1 Production state

| Item | Value |
|------|--------|
| **`videos.public`** | **`true`** |
| `public.videos` rows | **0** |
| `storage.objects` in `videos` bucket | **0** |
| `videos_bucket_select_guard` | **Present** |
| `app_authenticated_videos_bucket_read_v2` | **Present** |
| `app_public_bucket_read_v2` | **Excludes `videos`** (and `songs`) — `covers`, `albums`, `producer-beats`, `ringtone-previews` only |
| `schema_migrations` **`202612141200`** | **Not listed** (policies applied per [10P](./phase-10p-production-video-policy-migration-result.md); history parity optional) |
| `schema_migrations` **`202612171030`** | **Present** (songs guard) |

### 2.2 Code / route (unchanged; static tests **PASS**)

| Surface | Behavior on Production ref |
|---------|---------------------------|
| `POST /api/videos/{id}/playback` | `createSignedUrl`; no DB write ([10S.10](./phase-10s10-production-video-acceptance-preparation.md)) |
| Public URL synthesis | **Disabled** on locked ref (`video-private-bucket-policy.test.mjs` **PASS**) |
| Live **B6** | `POST …/playback` fake id → **`NOT_FOUND`**, no `signedUrl` (10S.17 reconfirm) |

### 2.3 Staging proxy vs Production gap

| Case | Staging | Production |
|------|---------|------------|
| B1 anon object deny | **Proven** (private bucket + guard) | **Policy-ready**; bucket still **public** |
| B5 signed playback bytes | **Proven** with fixture | **Blocked** — **no clear video row** |
| B8 owner upload/play | Partial / fixture | **NOT_VERIFIED** |

### 2.4 Safe `videos.public = false` transition?

| Question | Answer |
|----------|--------|
| Policy/code ready? | **Conditionally yes** (10P + 10S.10 code path) |
| Safe to flip **now**? | **No** — cannot prove B5/B1 byte matrix on live catalog; **zero** rows and **zero** objects |
| **Exactly missing** | (1) At least one **`moderation_state = clear`** Production video with Storage object. (2) Post-fixture **B5** (playback API + signed **ftyp**). (3) Optional **B8** owner upload/play. (4) **`videos.public = false`** authorized change + cache-bust CDN matrix ([10S.9](./phase-10s9-cdn-cache-and-production-private-media-readiness.md)). (5) Optional **`migration repair 202612141200`** for CLI history. |

### 2.5 Video acceptance verdict

| Verdict | **BLOCKED** (flip + sign-off) · **NOT READY** for private-bucket transition execution |

---

## 3. Local verification (exact results, 10S.17)

```text
npm run verify:private-media-delivery          → all modules PASS
node lib/verify-production-songs-bucket-transition.test.mjs → PASS
```

---

## 4. Outstanding checks (not invented)

| Area | Status | Blocks songs release? | Blocks video flip? |
|------|--------|----------------------|-------------------|
| HTTP service-role verifier row (real JWT) | **NOT_VERIFIED** | **No** (§1.2) | — |
| Owner `VERIFY_OWNER_ACCESS_TOKEN` — Storage folder + sales **GET** | **NOT_VERIFIED** | No for single-song catalog stream | — |
| Producer-beat Production fixture | **NOT_VERIFIED** (0 beats) | No (no beat catalog) | — |
| M2 / `SALES_STORAGE_UNAVAILABLE` on non-entitled download | **Separate track** ([10R.44](./phase-10r44-production-owner-acceptance-and-m2-investigation.md)) | No for bucket privacy | — |
| Refund / license correlation (R1) | **NOT_VERIFIED** without refunded inventory | No | — |
| Video B5/B8/B1 post-flip | **NOT_VERIFIED** | — | **Yes** |
| CDN long-tail stale **HIT** | **Monitor** | Low if origin deny holds | Same for video flip |

---

## 5. Android public release interaction

From [public-beta-readiness-master-audit.md](./public-beta-readiness-master-audit.md) (updated posture):

| Gate | Relation to 10S.17 |
|------|---------------------|
| **P0 — Production ringtone download on physical Android/iPhone** | **Still BLOCKED** (Phase 9D handset matrix) — **independent** of songs bucket privacy |
| **Production entitled ringtone server streams** | **PASS** (Phase 9C) |
| **Production songs private bucket + `/api/audio`** | **PASS** (§1) — supports catalog/listener audio on web/Capacitor; does **not** alone clear Play ship |
| **Production video private bucket** | **Not required** for Android ringtone P0; flip **blocked** anyway (§2) |
| **Google Play public release** | Documented **on hold** ([10P](./phase-10p-production-video-policy-migration-result.md)) |

**Conclusion:** **Songs private-media acceptance does not block Android release.** The **remaining Android blocker** is **physical device ringtone acceptance (9D)**, not the HTTP service-role verifier row. **Video private-bucket work does not gate** current Android P0 but remains **open** for media security completeness.

---

## 6. Master readiness summary

| Track | Verdict |
|-------|---------|
| **Production `songs` private storage** | **PASS** (with §1.2 limitation notation) |
| **Production `videos` private storage** | **BLOCKED** |
| **Private-media code/static CI** | **PASS** (`verify:private-media-delivery`) |
| **Android store ship** | **BLOCKED** (handset ringtone P0) |

---

## 7. Prerequisites for next phase

| Priority | Phase / action |
|----------|----------------|
| **P1** | **10S.18 (video)** — Owner publishes **one clear** Production video → B5/B1 matrix → authorized **`videos.public = false`** (mirror 10S.15 songs sequence). |
| **P2** | **Optional** — Export `MDB_PRODUCTION_SERVICE_ROLE_KEY` once → HTTP service-role **PASS** on transition verifier (audit trail only). |
| **P3** | **Owner readonly** — `VERIFY_OWNER_ACCESS_TOKEN` → M1/M2/R1/sales download on Production URL. |
| **P4** | **9D** — Physical Android/iPhone ringtone save/play (Android release gate). |
| **P5** | **M2** classifier fix — Production **503** `SALES_STORAGE_UNAVAILABLE` (entitlement, not Storage). |

---

## 8. Overall verdict (10S.17)

| Scope | Result |
|-------|--------|
| Consolidation objective | **PASS** |
| Songs Production acceptance | **PASS** |
| Videos Production readiness | **BLOCKED** |
| Android release | **BLOCKED** (9D; not songs HTTP verifier) |
| **Overall program** | **PARTIAL PASS** |

**Recommended next phase:** **10S.18** — [preparation complete](./phase-10s18-production-video-private-storage-transition-preparation.md); authorize **10S.19** (fixture + B5 + `videos.public = false`) and execute **9D** handset matrix.

**Private media (10S.18):** Songs **PASS**; video transition **prepared, not executed**; see [10S.18](./phase-10s18-production-video-private-storage-transition-preparation.md).

---

*End of Phase 10S.17.*