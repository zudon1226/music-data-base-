# MDB mixtape architecture — Artist vs DJ / Sound System (research draft)

**Status:** Architecture and policy research only. **Not** licensed for public uncleared DJ publishing.  
**Separate from:** Phase 10S.89 (producer credits migration / 503 guard).  
**Last updated:** 2025-12-30

## Executive summary

MDB today implements **one** mixtape product shape: a **multi-track** catalog (`mixtapes` + `mixtape_tracks`) aimed at creators who upload **discrete audio files** per track. Discovery and playback are live for **published + moderation clear** rows. There is **no** platform-wide sound-recording license, **no** audio fingerprinting pipeline, and **no** DJ-specific rights workflow. Public landing copy already says “DJ mixtapes,” which is **marketing language** — not a legal basis to stream third-party recordings.

This document proposes splitting **Artist Mixtapes** (owned/authorized multi-track releases) from **DJ / Sound System Mixtapes** (continuous performances, various featured artists) with **hard gates**: uncleared DJ mixes stay **draft / private / admin-review**; downloads and monetization **off by default**.

---

## 1. Existing MDB functionality (codebase review)

### 1.1 Discovery and playback

| Area | Implementation |
|------|----------------|
| Nav | `Mixtapes` view for all signed-in roles (`lib/home-mixtape-discovery.test.mjs`) |
| Home shelf | `lib/home-mixtape-discovery.ts` — RLS `published` + `moderation_state = clear` |
| Playback | Private `mixtapes` storage bucket; signed URLs via `app/api/mixtapes/playback` |
| Player | `lib/mixtape-playback-client.ts`; mixtape tracks flagged `song.mixtapeId` — URLs not persisted |

### 1.2 Data model (runtime; migration SQL not in repo)

Types in `lib/mixtape-types.ts`:

- **`mixtapes`:** title, description, category, genre, cover, status (`draft` \| `published` \| `archived`), moderation (`clear` \| `takedown_pending` \| `removed`), counters.
- **`mixtape_tracks`:** position, per-track file metadata, same status/moderation pattern.
- **`mixtape_categories`:** taxonomy slugs/labels.

**Gap:** No `mixtape_kind`, no continuous single-file DJ upload, no tracklist timestamps, no rights-review state, no territory rules.

### 1.3 Creator access

- `can_create_mixtapes` RPC (`lib/mixtape-access.ts`) — message: “approved DJs, Artists, and Producers.”
- Signup types today: `listener`, `artist`, `producer`, `artist_producer`, `podcaster` — **no** `dj` or `sound_system` account type (`lib/public-signup-audience.ts`).
- Album upload kinds include **“Mixtape”** as content kind (`lib/upload-music-genres.ts`) — artist **album** path, not the `mixtapes` table studio.

### 1.4 APIs

- `GET/PATCH` `app/api/mixtapes/[id]`
- `POST` `app/api/mixtapes/playback` (play + session)
- No public “create mixtape” route grep in `app/api/mixtapes/` beyond the above (studio wiring may live in `page.tsx` or unfinished).

### 1.5 Legal / copyright today

- **Creator / Upload Agreement** — ownership/control representation for Artist & Producer uploads (`lib/legal-policy-content.ts`).
- **DMCA policy** — notice/counter-notice template text; **no** automated claim workflow tied to DB.
- **Platform admin UI** — `copyrightClaims` stored in **localStorage** on `app/page.tsx` (prototype), not production copyright ops.
- **No** Content ID-style reference, fingerprint jobs, or rights-holder accounts.

### 1.6 Monetization / beta locks

Public beta payment, subscription checkout, and payouts remain frozen (per production-first workflow). Mixtape playback does not expose purchase flows in current shelf UI.

### 1.7 Tests

| Script | Scope |
|--------|--------|
| `lib/home-mixtape-discovery.test.mjs` | Shelf building, nav |
| `lib/home-mixtape-playback.test.mjs` | Client playback wiring |
| `lib/mixtape-playback-route.test.mjs` | API auth, no client path leak |
| `lib/mixtape-validation.test.mjs` | File type/size |
| Staging E2E creds loader | `scripts/lib/load-mixtape-staging-e2e-credentials.mjs` |

**New (this workstream):** `lib/mixtape-architecture.test.mjs` — documents intended kinds and publish gates (no DB).

---

## 2. Product model — two mixtape kinds

### 2.1 Artist Mixtape

**Intent:** Creator-owned or fully authorized **multi-track** release (same spirit as EP/album).

| Capability | Notes |
|------------|--------|
| Multiple audio files | Reuse `mixtape_tracks` |
| Producer credits | Reuse Phase 10S.88+ `producer_credits` jsonb when migrated |
| Track order | `position` |
| Declaration | **Artist Mixtape Rights Declaration** (draft legal doc) — ownership/authorization |
| Publish gate | Creator agreement + validations + optional fingerprint **clear** later |
| Downloads / sales | Off during beta; future tie to entitlements |

### 2.2 DJ / Sound System Mixtape

**Intent:** **One continuous** recording of a live set / radio show; **featured artists** are credited, not “owned” by the DJ.

| Capability | Notes |
|------------|--------|
| Single continuous file | New storage role + duration limits (separate from 100MB/track cap) |
| DJ / selector / sound system names | Metadata fields; link to profile ids where applicable |
| Various artists | Tracklist rows: title, featured artist, timestamp, ISRC optional |
| Rights metadata per segment | Recording + composition refs, rights-holder ids, claim status |
| Declaration | **DJ Performance Upload Declaration** — no false ownership of masters |
| Review | `copyright_review_status` — **required** before `published` |
| Default policy | `allow_public_streaming = false`, `allow_download = false`, `allow_monetization = false` until cleared |
| Territory | Optional `playback_territories_allow` / `deny` when license registry entries exist |

**Explicit non-goals for DJs:** Do not require DJs to select “I own this master” for third-party tracks. Do not model DJ mixes as `albums` with per-track ownership.

---

## 3. External licensing research (for MDB planning only)

> Mixcloud and YouTube arrangements **do not transfer** to MDB. Below informs **gaps** and **design**, not MDB’s legal status.

### 3.1 Mixcloud (licensed UGC radio platform)

- Mixcloud states it is **licensed** with rightsholders and uses identification to **track, monetize, or disable** content ([Mixcloud licensing FAQ](https://help.mixcloud.com/hc/en-us/articles/360004185159-Is-Mixcloud-licensed-to-play-copyrighted-music)).
- **Featured Artist Rules** limit tracks per artist/release per show; scans at upload; waivers only from **rightsholders** ([Featured Artist Rules](https://help.mixcloud.com/hc/en-us/articles/360004031080-What-are-the-Featured-Artist-Rules-and-why-is-my-upload-unavailable-for-copyright-reasons)).
- **Implication for MDB:** A rule set copied from Mixcloud without **equivalent licenses** would block most DJ mixes **without** providing legal cover. MDB must implement **identification + policy + licenses** or keep mixes **private/unpublished**.

### 3.2 US statutory webcasting (SoundExchange)

- §112/114 licenses apply to **noninteractive** digital audio services with strict playlist/foreknowledge limits ([SoundExchange Licensing 101](https://www.soundexchange.com/service-provider/licensing-101/)).
- **Interactive** on-demand (listener picks track, full published tracklists) generally **does not** qualify — **direct licenses** needed.
- **Implication:** Public DJ mix playback with seekable tracklists and on-demand replay is **not** solved by “webcaster” statutory license alone. Geofencing does **not** remove US obligation for internet transmissions.

### 3.3 DMCA / MMA (US)

- DMCA safe harbor: notice-and-takedown process ([copyright.gov DMCA](https://www.copyright.gov/dmca/)) — MDB policy text exists; needs **operational** design (agent, repeat infringer, counter-notice).
- Music Modernization Act / mechanical licensing ([copyright.gov MMA FAQ](https://www.copyright.gov/music-modernization/faq.html)) — relevant for **compositions** in interactive streaming, separate from sound recording rights for DJ mixes.

### 3.4 YouTube Content ID (reference model — not MDB license)

| Layer | YouTube-style concept | MDB equivalent (proposed) |
|-------|----------------------|---------------------------|
| **Identification** | Audio fingerprint ↔ reference file | Vendor scan job → `content_identification_matches` |
| **Claim** | Rightsholder policy on matched content | `copyright_claims` (match, territory, action) |
| **Authorization** | License / allowlist / catalog grant | `licensing_registry_entries` |
| **Monetization** | Ad revenue split | **Disabled** in beta; separate `monetization_eligibility` |

**Separation:** Identification ≠ permission to stream. DJ declaration ≠ monetization eligibility.

---

## 4. Identification vendors (feasibility, no integration)

| Vendor | Fit | Pricing (public / indicative) | MDB beta stance |
|--------|-----|----------------------------------|-----------------|
| **ACRCloud** | Music ID, file scan, ISRC/3rd-party IDs; custom buckets | 14-day trial; usage-metered; enterprise negotiated ([ACRCloud](https://www.acrcloud.com/music-recognition/)) | **No paid API** until legal + budget sign-off |
| **Audible Magic** | Industry-standard UGC scanning for platforms | Enterprise sales only | Evaluate in RFP; no commit |
| **Pex / Vobile** | UGC search, modified audio, platform ACR | Discovery from ~$1/asset/mo (10 min chunks); Search enterprise ([Pex](https://pex.com/)) | **No** production scanning without contract |

**Engineering note:** Continuous DJ sets need **segment scanning** (multiple windows per file), not single 10s clip — cost scales with duration.

---

## 5. Proposed schema (DRAFT — do not apply without owner migration review)

```sql
-- DRAFT ONLY — not in migration queue

-- mixtape_kind: 'artist_multitrack' | 'dj_continuous'
alter table public.mixtapes add column if not exists mixtape_kind text not null default 'artist_multitrack';

-- DJ / sound system metadata (nullable for artist kind)
-- dj_display_name, selector_display_name, sound_system_name text
-- event_name text, recorded_at timestamptz
-- continuous_audio_storage_path text  -- single file
-- continuous_duration_seconds int

-- Policy flags (DJ defaults false)
-- allow_public_streaming boolean default false
-- allow_download boolean default false
-- allow_monetization boolean default false
-- copyright_review_status text  -- pending | in_review | cleared | blocked | expired
-- rights_basis_code text        -- e.g. dj_owned_segments_only | platform_license | rightsholder_waiver

-- Tracklist for DJ (timestamps); artist tracks keep mixtape_tracks rows
-- mixtape_tracklist_segments (
--   mixtape_id, position, start_ms, end_ms,
--   segment_title, featured_artist_name,
--   isrc, recording_rights_holder_ref, composition_rights_holder_ref,
--   identification_match_id uuid null,
--   claim_status text
-- )

-- Licensing registry (platform legal ops)
-- licensing_registry_entries (
--   id, rights_holder_account_id, catalog_scope,
--   territories text[], permitted_uses text[],
--   effective_from, expires_at,
--   royalty_obligation_ref text, source_agreement_id
-- )

-- Identification pipeline
-- content_fingerprint_jobs (content_type, content_id, vendor, status)
-- content_identification_matches (job_id, vendor_track_id, isrc, confidence, start_ms, end_ms)

-- Copyright claims (production, not localStorage)
-- copyright_claims (
--   content_type, content_id, claimant_rights_holder_id,
--   status, policy_action, territory, dispute_state
-- )
```

---

## 6. Creator registration and studios

| Role (proposed) | Studio | Permissions |
|-----------------|--------|-------------|
| `artist` / `producer` / `artist_producer` | Artist Studio + **Artist Mixtape** | Existing; `artist_multitrack` only by default |
| **`dj`** (new) | **DJ Studio** | Create `dj_continuous`; publish only after review |
| **`sound_system`** (new, optional) | DJ Studio or linked org profile | Promoter/system attribution fields |
| `podcaster` | Podcast Studio | Unchanged |
| `listener` | — | No mixtape create |

**Preserve:** All current roles, `can_create_mixtapes` semantics extended via migration (e.g. DJ approval flag), not replacement.

---

## 7. Agreements (legal review only)

Drafts under `docs/legal/drafts/` (not bound, not shown in signup until counsel approves):

- `artist-mixtape-rights-declaration.md`
- `dj-performance-upload-declaration.md`
- `content-rights-declaration-framework.md`

**Separation:** General Creator / Upload Agreement stays; kind-specific declarations are **additional** attestations at publish time.

---

## 8. Admin and operations (future)

- Copyright dashboard: queue of `copyright_review_status = pending`, match overview, territory blocks.
- Repeat infringer policy tied to user id (not localStorage).
- Royalty reporting: export tables only; **no** payout enablement in beta.

---

## 9. Implementation progress

| Item | Status |
|------|--------|
| Architecture doc (this file) | **Done** |
| Draft legal declarations | **Done** (draft) |
| `lib/mixtape-architecture.ts` kinds + gates | **Done** (code-only) |
| DB migrations | **Not started** (blocked) |
| DJ Studio UI | **Not started** |
| Fingerprint vendor integration | **Not started** (blocked) |
| Public uncleared DJ publish | **Forbidden** |

---

## 10. Test results

```bash
node lib/mixtape-architecture.test.mjs   # kinds, publish gates, beta locks
node lib/home-mixtape-discovery.test.mjs # existing shelf
node lib/mixtape-validation.test.mjs     # file validation
```

---

## 11. Licensing blockers (release)

1. **No platform sound-recording / performing rights** for third-party content in DJ mixes.  
2. **No fingerprinting** → cannot enforce Mixcloud-like rules or YouTube-like claims.  
3. **Interactive playback** model incompatible with statutory webcaster license alone.  
4. **Promotional / non-commercial** use is **not** assumed exempt.  
5. **Public publishing** of DJ mixes with unidentified masters must remain **off** until `rights_basis` verified.  
6. **Paid vendor APIs** and **external license agreements** require owner approval.

---

## 12. Relation to Phase 10S.90

Producer credits and migration preflight (10S.89–10S.90) apply to **artist-owned** upload rows (`songs`, `videos`, `albums`, `producer_beats`). DJ continuous mixes use a **different** rights path; do not require DJs to fill `producer_credits` as ownership. Artist multitrack mixtapes may adopt producer credits per track after migration.

**PR #30 head (other workstream):** `c155fe1` — universe hero UI; unrelated to mixtape schema.