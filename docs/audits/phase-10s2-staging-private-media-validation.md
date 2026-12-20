# Phase 10S.2 — Staging private-media validation

**Repository:** `<repo>`  
**Staging Supabase:** `jzlegcbotqfzevtczwhx`  
**Production:** unchanged — `songs` / `videos` buckets remain **`public: true`**; no Production DB or Storage mutations in this phase.  
**Executed:** 2026-12-17 (agent run)  
**Boundary:** Read-only staging Supabase REST/Storage probes; local `verify:*` tests; localhost staging dev for app-route proof only. **No** staging seeds, migrations, Storage writes, or `verify-sales-license-auth.mjs`. **No** commit, push, merge, or deploy.

---

## 1. ST-1 through ST-8 (from Phase 10S.1 §7.1)

| ID | Scenario | Bucket | Expected (10S.1) |
|----|----------|--------|------------------|
| **ST-1** | Anon `GET /storage/v1/object/public/songs/{path}` | songs | **403/404** after private |
| **ST-2** | Anon `GET /storage/v1/object/public/videos/{path}` | videos | **403/404** after private |
| **ST-3** | Anon `GET /api/audio?songId&path` clear song | songs | **200** audio |
| **ST-4** | Owner `GET /api/sales/download` non-entitled | songs | **403** `PURCHASE_REQUIRED` |
| **ST-5** | Owner `GET /api/sales/download` completed purchase | songs | **200** bytes (M1) |
| **ST-6** | `POST /api/videos/{id}/playback` clear video | videos | **200** + signed URL |
| **ST-7** | Service-role `storage.download` same path as `/api/audio` | songs | **200** (infra) |
| **ST-8** | Producer beat marketplace card play | songs | **`/api/audio`** only |
| *(ST-9)* | Ringtone ticket download | ringtone-* | **200** unchanged *(out of scope this run)* |

---

## 2. Executive verdict (10S.2)

| Area | Result |
|------|--------|
| Staging bucket flags | **`songs.public = false`**, **`videos.public = false`** (service-role bucket list) |
| App delivery (ST-3, ST-6) | **PASS** on localhost `@3010` with `preview-staging` identity |
| Direct Storage anon matrix (ST-1, ST-2) | **Mixed** — public URLs denied; **songs** anon object API still streams bytes |
| Sales entitlement HTTP (ST-4, ST-5) | **NOT RUN** — no owner JWT in staging env; **0** `purchase_history` rows |
| Official staging gate scripts | **BLOCKED** on Node **20.20.2** (`@supabase/supabase-js` WebSocket) |
| Hosted Vercel Preview | **410** on Phase 10A URL — no live Preview URL in `.env.staging.local` |
| Production | **Untouched** |

---

## 3. Results matrix — **actual** vs **static/mock** vs **blocked**

| ID | Class | Result | Evidence |
|----|-------|--------|----------|
| **ST-1** | **Actual (staging Storage)** | **PARTIAL** | Anon `/object/public/songs/…` → **400** JSON (`Bucket not found`). Legacy row `audio_url` public HEAD → **400** JSON. **Gap:** anon `/object/songs/{path}` → **200** `audio/wav` (direct byte leak via Storage API despite `public: false`). |
| **ST-2** | **Actual (staging Storage)** | **PASS (deny)** | Anon `/object/public/videos/…` → **400** JSON. Anon `/object/videos/{path}` → **400** (`Object not found` — object exists for service-role; consistent with deny/hide for anon). Legacy `video_url` public HEAD → **400** JSON. |
| **ST-3** | **Actual (app + staging backend)** | **PASS** | `GET http://127.0.0.1:3010/api/audio?songId=6a8d025f-…&path=90eae5ff-…/hosted-audio-….wav` → **200** `audio/wav`, **1,764,044** bytes, RIFF header valid. Server identity: `serverProjectRef=jzlegcbotqfzevtczwhx`, `mode=preview-staging`. |
| **ST-4** | **Blocked** | **NOT RUN** | Requires owner Bearer on `/api/sales/download` (non-entitled fixture id). No `PRODUCTION_OWNER_*` / staging owner token in `.env.staging.local`. |
| **ST-5** | **Blocked** | **NOT RUN** | Staging `purchase_history` **count 0**; no completed rows. M1 fixture not seeded (not authorized this run). |
| **ST-6** | **Actual (app + staging backend)** | **PASS** | `POST http://127.0.0.1:3010/api/videos/d04872f4-4428-4572-9aac-73564426d952/playback` → **200** `{ ok: true }`, signed URL host `jzlegcbotqfzevtczwhx.supabase.co`; signed HEAD **200** `video/mp4`; range **ftyp** OK. |
| **ST-7** | **Actual (staging Storage)** | **PASS** | Service-role `GET /storage/v1/object/songs/{path}` → **200** `audio/wav`; `GET …/videos/{path}` → **200** `video/mp4`. |
| **ST-8** | **Static / mock** | **PASS** | `npm run verify:private-media-delivery` (includes queue `resolveSongPlayableUrl` → `/api/audio?` for legacy `audio_url` shapes; producer-beat helpers). No live marketplace UI beat on staging (`beats=0` pattern on Production). |

### 3.1 Local-only verifier bundle (static + policy mocks)

```text
npm run verify:private-media-delivery  → PASS (all 7 modules, 2026-12-17)
```

No Production or staging network in that command beyond env fixtures inside tests.

### 3.2 Script tooling blockers (not staging data failures)

| Script | Outcome |
|--------|---------|
| `scripts/verify-staging-video-rls-storage.mjs` | **Crash** Node 20 — WebSocket required (`ws` transport or Node **≥ 22**) |
| `scripts/verify-staging-video-playback-http.mjs` | Same **`createClient`** crash before HTTP step |
| Phase 10A Preview URL | **410 Gone** — cannot host ST-3/ST-6 without new Preview deploy or localhost |

**Workaround used:** REST + `fetch` probes (no `supabase-js` client) and localhost `run-staging-dev.mjs` for app routes.

---

## 4. Staging catalog — video privacy acceptance candidate

**Recommended primary row (ST-6 / signed playback acceptance):**

| Field | Value |
|-------|--------|
| `id` | `d04872f4-4428-4572-9aac-73564426d952` |
| `title` | `MDB Staging Video Test` |
| `moderation_state` | `clear` |
| `storage_path` | `07fdeef9-ed27-463c-82a1-9ce7aa5e0f8b/1794934425274-mdb-staging-video-test.mp4` |

**Alternate (same title/state):** `d515c819-e1a1-4332-98f4-bf9c99989fbc`.

Object present in bucket (service-role list/download confirmed). Anon direct object GET returns **not found**; playback for clear catalog is via **`POST /api/videos/{id}/playback`** (verified ST-6).

**Sample clear song for ST-3 / future M1:** `6a8d025f-2ea1-418b-982c-77e0685a396a` with `storage_path` under `90eae5ff-…/hosted-audio-….wav`. **All sampled songs with `storage_path` (5 rows) still carry legacy `/object/public/songs/` `audio_url` strings** — UI should use `/api/audio` (ST-8 static coverage); public URL path is **not** served on staging.

---

## 5. M1 staging completed-purchase fixture — **proposed only** (not executed)

### 5.1 Preconditions (read-only checks)

| Check | Staging state |
|-------|----------------|
| `purchase_history` reachable | **Yes** (PostgREST **200**, `Content-Range: */0`) |
| Completed purchases | **None** |
| Target song exists | e.g. `6a8d025f-2ea1-418b-982c-77e0685a396a` with `storage_path` |
| Owner `user_id` | Must match JWT `sub` of staging owner account used in browser/tests (**not** stored in `.env.staging.local`) |

### 5.2 Safe creation approach

- **Role:** `service_role` only (authenticated INSERT cannot set `status=completed` with provider fields per trigger; service role bypasses client field clearing for provider columns).
- **Payment fields:** Leave `payment_provider`, `provider_*`, `payment_confirmed_at` **NULL** for a synthetic completed row (allowed by schema).
- **License columns:** Use defaults from phase 5D migrations (`license_type ''`, `license_terms '[]'`, `license_id ''`) unless testing beat license paths.

### 5.3 Illustrative INSERT (authorize before run)

Replace `OWNER_USER_UUID` with the staging owner’s `auth.users.id`.

```sql
INSERT INTO public.purchase_history (
  id,
  user_id,
  item_id,
  item_type,
  title,
  creator_name,
  cover_url,
  download_url,
  price_cents,
  currency,
  status,
  purchased_at
) VALUES (
  gen_random_uuid(),
  'OWNER_USER_UUID'::uuid,
  '6a8d025f-2ea1-418b-982c-77e0685a396a',
  'song',
  'MDB Staging M1 Fixture Song',
  '',
  '',
  '',
  0,
  'USD',
  'completed',
  now()
)
RETURNING id, user_id, item_id, status;
```

Optional: add `download_vault` row referencing `purchase_id` only if a test explicitly exercises vault URL paths (sales download resolver may use song `storage_path` after entitlement).

### 5.4 Cleanup (after ST-5 proof)

```sql
DELETE FROM public.download_vault
WHERE purchase_id IN (
  SELECT id FROM public.purchase_history
  WHERE item_id = '6a8d025f-2ea1-418b-982c-77e0685a396a'
    AND title = 'MDB Staging M1 Fixture Song'
);

DELETE FROM public.purchase_history
WHERE item_id = '6a8d025f-2ea1-418b-982c-77e0685a396a'
  AND title = 'MDB Staging M1 Fixture Song'
  AND user_id = 'OWNER_USER_UUID'::uuid;
```

Prefer deleting by returned fixture `id` from `RETURNING` if multiple rows could collide.

### 5.5 Safety notes

- Staging only; does **not** imply Production seeding.
- Do **not** run `scripts/verify-sales-license-auth.mjs` until explicitly authorized.
- After insert, re-run **ST-4** (non-entitled id) and **ST-5** (entitled song) with owner Bearer on localhost `@3010` or a fresh Preview URL.

---

## 6. M2 / `purchase_history` instability (read-only investigation)

### 6.1 Production symptom ([10R.44](./phase-10r44-production-owner-acceptance-and-m2-investigation.md))

- `GET /api/sales/download` with non-entitled fixture id → **503** `SALES_STORAGE_UNAVAILABLE`.
- Classifier in `lib/sales-download-entitlement.ts` maps Supabase errors whose message contains **`purchase_history`** or **`does not exist`** to that code **before** any song Storage I/O.

### 6.2 Staging contrast (this run)

| Probe | Result |
|-------|--------|
| Service-role `GET /rest/v1/purchase_history` | **200**, total **0** |
| Service-role `GET …?status=eq.completed` | **200**, total **0** |

Staging schema exposure for `purchase_history` is **healthy** at the REST layer. This does **not** reproduce Production M2 **503**; it only shows entitlement **ST-5** is blocked by missing data, not missing table.

### 6.3 Code asymmetry (likely misclassification vector on Production)

| Location | `schema cache` / `PGRST205` treated as missing table? |
|----------|--------------------------------------------------------|
| `app/api/sales/route.ts` `isMissingSalesTable` | **Yes** — includes `schema cache`, `does not exist`, table names |
| `lib/sales-download-entitlement.ts` | **No** — only `purchase_history` substring and `does not exist` |

A transient PostgREST **`schema cache`** error on the **scoped** `purchase_history` SELECT inside `authorizeSalesCatalogDownload` may return **500** `ENTITLEMENT_CHECK_FAILED` or, if the message happens to include `purchase_history`, **503** `SALES_STORAGE_UNAVAILABLE` — while `GET /api/sales` may still return **200** with `setupRequired` via the broader classifier. This matches **M0 PASS + M2 NOT_VERIFIED** without invoking private bucket logic.

**Recommended follow-up (separate PR, no Production mutation):** align download-path classification with `isMissingSalesTable` (or narrow 503 to verified missing-table codes only); re-run owner readonly acceptance.

### 6.4 Staging M2 prediction

With **0** rows and a working SELECT, owner JWT + non-entitled `itemId` should yield **403** `PURCHASE_REQUIRED` (not verified this run — no owner token).

---

## 7. ST-1 policy interpretation (staging)

Staging buckets are **`public: false`**, so `/object/public/{bucket}/…` correctly returns **400** (`Bucket not found`).

Remaining **songs** exposure: migration policy family `app_public_bucket_read_v2` allows **anon SELECT** on `storage.objects` where `bucket_id IN ('songs', 'videos', …)`. That explains **anon `/object/songs/…` → 200** even when the bucket flag is private. **Videos** sampled path returns **object not found** for anon despite permissive policy name — treat as **effective deny** for ST-2 on the acceptance video path; reconcile with a full RLS script once Node 20 gate is unblocked.

**Product implication:** Private bucket flag alone is **insufficient** for songs anon byte denial on staging; Production flip planning must assume **`/api/audio`** (and sales entitlement) as the intended listener surface, and optionally tighten Storage RLS in a **separate** migration (not in this phase).

---

## 8. Legacy URL rejection

| Surface | Staging result |
|---------|----------------|
| `/storage/v1/object/public/songs/…` | **400** JSON (private bucket) |
| `/storage/v1/object/public/videos/…` | **400** JSON |
| App queue / catalog helpers | **Static PASS** — legacy `audio_url` remapped to `/api/audio?` (`lib/private-media-delivery.test.mjs`) |

---

## 9. Remaining blockers

1. **Owner-authenticated ST-4 / ST-5** — need staging owner Bearer (browser login or `accounts.env` pattern used by other verify scripts).
2. **M1 fixture** — authorized **service_role INSERT** on staging only (§5).
3. **Gate scripts on Node 20** — add `ws` transport or run gates on Node **≥ 22**.
4. **Live Vercel Preview URL** — deploy or set `PHASE8D_PREVIEW_BASE_URL` / `VERIFY_STAGING_DEV_URL` for hosted ST-3/ST-6 parity (localhost proof is sufficient for code path, not for CDN/edge).
5. **ST-1 songs anon object API** — policy/bucket matrix vs Production acceptance criteria **P-B**; may require RLS change beyond bucket flip.
6. **Production M2** — log correlation + classifier alignment (§6.3); not staging-validated.

---

## 10. Proposed staging actions (authorization required — **none executed in 10S.2**)

| Step | Action | Mutating? |
|------|--------|-----------|
| A1 | Insert M1 `purchase_history` row (§5) | **Yes** (DB) |
| A2 | Owner session: `GET /api/sales/download` entitled + non-entitled (ST-4, ST-5) | No |
| A3 | Redeploy Preview @ current `main` SHA with staging env; run `verify-staging-video-security-gate` on Node 22 | Deploy only |
| A4 | Optional: tighten `storage.objects` SELECT for `songs` when `public=false` | **Yes** (migration) |
| A5 | M1 cleanup DELETE (§5.4) | **Yes** (DB) |

**Explicitly deferred:** `verify-sales-license-auth.mjs`, Production bucket privacy, any Production `purchase_history` writes.

---

## 11. Phase 10S.2 verdict

| Item | Result |
|------|--------|
| ST matrix enumerated | **ST-1–ST-8** (ST-9 noted, not run) |
| Actual staging/app proof | **ST-3, ST-6, ST-7** PASS; **ST-1** partial; **ST-2** deny PASS |
| Static tests | **PASS** (`verify:private-media-delivery`) |
| HTTP entitlement tests | **Blocked** (ST-4, ST-5) |
| M1 fixture | **Documented**, not created |
| M2 investigation | **Code + staging table health** documented; Production fix is follow-up PR |
| Production | **Unchanged** |

**Next milestone:** ~~Owner-authorized staging **A1 → A2 → A5**~~ → completed in [phase-10s3](./phase-10s3-staging-m1-entitlement-test.md). Optional Production **videos** bucket flip with **B5** using catalog video TBD on Production ([10S.1](./phase-10s1-private-bucket-readiness.md)).

### 10S.2 addendum (post–10S.3)

| ID | Update |
|----|--------|
| **ST-4** | **PASS** on staging — see [10S.3](./phase-10s3-staging-m1-entitlement-test.md) |
| **ST-5** | **PASS** on staging (M1 fixture; entitled download **200** WAV) |

---

*End of Phase 10S.2.*