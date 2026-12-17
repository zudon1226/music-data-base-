# Phase 10R.30 — Secure browser-session handoff investigation

**Repository:** `/home/music_data_base/mdb/music-data-base-clone/music-data-base-`  
**Branch:** `fix/phase-10r-private-media-delivery`  
**Method:** Read-only code inspection. **No** verifier run, **no** Production/staging mutation, **no** auth config change.

---

## 1. Auth initialization and session retrieval (existing)

| Layer | Implementation |
|-------|----------------|
| Browser client | `getDesktopSupabaseClient()` → `createDesktopSupabaseAuthClient()` (`lib/supabase.ts`, `lib/supabase-auth-client.ts`) |
| Runtime singleton | `globalThis.__mdb_desktop_supabase_client__` |
| Persistence | `persistSession: true`, storage adapter `createSupabaseAuthStorage()` → **`window.localStorage`** (or biometric-gated memory when enrolled — `lib/supabase-auth-storage.ts`) |
| Production storage key | `resolveSupabaseAuthStorageKey()` → **`sb-aehuszoadgqtbkxsliyy-auth-token`** (`lib/supabase-config-constants.ts`, `lib/supabase-config.ts`, `lib/auth-session.ts`) |
| Origin | Owner browser: **`https://www.digitalmusicdatabase.com`** |
| Canonical session read | **`await client.auth.getSession()`** → `data.session.access_token` (`lib/auth-session.ts`, `lib/client-api-auth.ts`) |
| API bearer rules | `isAcceptableDesktopAccessToken`: `eyJ` + **3** JWT segments (`lib/desktop-auth-recovery-gate.ts`) |
| Stored JSON | GoTrue session object (`access_token`, `refresh_token`, `expires_at`, …; optional `user`). Legacy wrapper `{ currentSession }` supported by `readStoredAuthSession()` |

---

## 2. Is there a built-in secure browser → terminal handoff?

**No dedicated handoff path exists** for the 10R.28 read-only verifier.

| Mechanism | Suitable? | Notes |
|-----------|-----------|--------|
| **`VERIFY_OWNER_ACCESS_TOKEN` + `verify:production-owner-readonly`** | **Consumer only** | Reads `process.env` in the **same shell** as `npm` (`lib/verify-production-owner-readonly.mjs`) |
| **`verify:production-owner-token-structure`** | **Local gate** | JWT **shape** only; no network; no token in stdout (`scripts/validate-production-owner-token.mjs`) |
| **`scripts/verify-sales-license-auth.mjs`** (authenticated) | **No** | Mutating POST (`clearCart`, checkout, license POST) on Production |
| **`scripts/verify-production-clean-replacement.mjs`** | **No** | Playwright + optional password; not browser-session export |
| **`scripts/exchange-owner-magic-link.mjs`** | **No** | Writes **`tmp-owner-session.json`** with tokens (persisted file) |
| **`scripts/final-owner-verification-sweep.mjs`** | **No** | Password/magic-link flows; not live browser session export |
| **In-app “copy token for CLI” UI** | **Absent** | No product surface for terminal handoff |

**Conclusion:** Supported pattern today is **owner-operated manual handoff**: read `session.access_token` from the **same session** the app uses (`getSession()` / localStorage field), load into **process environment** via **silent terminal input**, validate with **`verify:production-owner-token-structure`**, then run GET-only verifier.

---

## 3. Required verifier environment (from repo)

| Variable | Value |
|----------|--------|
| **`VERIFY_BASE_URL`** | **`https://www.digitalmusicdatabase.com`** (production-first workflow; verify script defaults) |
| **`VERIFY_OWNER_ACCESS_TOKEN`** | Supabase user **`access_token`** JWT only (not `refresh_token`, not service-role, not anon, not `VERCEL_OIDC_TOKEN`) |

Verifier does **not** load `.env.local` for these variables.

---

## 4. Safe owner procedure (no token in chat, no file, no echo)

**Use one terminal window** for Steps 2–5.

### Step A — Firefox: confirm session shape (no token printed)

On **https://www.digitalmusicdatabase.com**, Console:

```javascript
(async () => {
  const { data } = await globalThis.__mdb_desktop_supabase_client__.auth.getSession();
  const t = data?.session?.access_token?.trim() || "";
  const n = t ? t.split(".").length : 0;
  console.log({ segmentCount: n, startsWithEyJ: t.startsWith("eyJ") });
})();
```

Require **`segmentCount: 3`** and **`startsWithEyJ: true`**.

### Step B — Firefox: copy **only** `access_token` (user gesture)

**Storage → Local Storage → `https://www.digitalmusicdatabase.com` → `sb-aehuszoadgqtbkxsliyy-auth-token`**

Copy **only** the **`access_token`** string (not `refresh_token`, not whole JSON).  
Avoid `navigator.clipboard.writeText` from async console (Firefox **user activation** may block).

### Step C — Terminal: base URL + silent paste

```bash
cd /home/music_data_base/mdb/music-data-base-clone/music-data-base-
export VERIFY_BASE_URL=https://www.digitalmusicdatabase.com
set +o history
read -rs VERIFY_OWNER_ACCESS_TOKEN
export VERIFY_OWNER_ACCESS_TOKEN
echo
set -o history
```

Paste once at `read -rs`; do not paste into chat or git.

### Step D — Local structure check (not full verifier)

```bash
npm run verify:production-owner-token-structure
```

Require `jwtStructureOk: true`, `preflightOk: true`.

### Step E — When authorized later (GET-only)

```bash
npm run verify:production-owner-readonly
```

---

## 5. Failure modes (observed)

| Symptom | Cause |
|---------|--------|
| Missing `VERIFY_*` | `npm` run in a **different** shell than `export` / `read -rs` |
| `segmentCount=1` | **`refresh_token`** or opaque string exported instead of **`access_token`** |
| Clipboard blocked | Async console copy; use **Storage manual copy** (Step B) |

---

## 6. Safest minimal implementation (not built — awaits approval)

If manual JSON copy remains error-prone, the **smallest** repo addition would be:

- **Read-only helper** (e.g. extend `scripts/validate-production-owner-token.mjs` docs or a **`handoff-check` subcommand**) that:
  - Documents **getSession()** + storage key in stdout **without** ever reading browser storage from Node (browser remains source of truth).
  - Optionally accepts token **only from stdin** (`read -rs` wrapper script) and runs existing `assessAccessTokenJwtStructure` — **no file write**.

**Not recommended without explicit approval:**

- Writing tokens to `tmp-owner-session.json` (pattern in `exchange-owner-magic-link.mjs`).
- Auto-loading `.env.local` for `VERIFY_OWNER_ACCESS_TOKEN` (wrong-project risk).
- New in-app UI that displays or logs tokens.

**No auth-related code changes were made in 10R.30.**

---

## 7. Boundaries

- Unrelated working-tree changes: **preserved**
- Production verifier: **not run**
- Tokens: **not requested or recorded** in this audit

---

## 8. Phase 10R.30 — Production owner JWT failure diagnosis

**Symptom (owner run):** P1 identity PASS (unauthenticated). A1 catalog audio PASS. **M0 `/api/sales` and L0 `/api/licenses` → 401** with  
`invalid JWT: token is malformed: could not base64 decode signature: illegal base64`.  
**L2** cross-user probe → **401** (not **403**).

### 8.1 Exact browser source of `access_token`

| Step | Source |
|------|--------|
| Persistence | `localStorage` key **`sb-aehuszoadgqtbkxsliyy-auth-token`** (or biometric memory when enrolled) |
| Live read (same as app API calls) | `globalThis.__mdb_desktop_supabase_client__.auth.getSession()` → **`data.session.access_token`** |
| App filter before Bearer | `readAccessTokenFromSession()` / `isAcceptableDesktopAccessToken()` (`lib/desktop-auth-recovery-gate.ts`) — **shape only** (`eyJ` + 3 segments) |
| Sales/licenses server | `requireAuthenticatedSalesUser` → `resolveStrictRequestUserId` → Supabase **`auth.getUser(accessToken)`** (`lib/request-auth.ts`, `lib/sales-auth.ts`) |

Canonical product constant: `ACCESS_TOKEN_SOURCE = "supabase.auth.getSession().session.access_token"` (`lib/client-api-auth.ts`).

### 8.2 Verifier scripts — parsing and transformation

| Component | Behavior |
|-----------|----------|
| `scripts/verify-production-owner-readonly.mjs` | Passes `process.env` only; **no** `.env.local` |
| `normalizeOwnerAccessToken` | `trim`, strip wrapping quotes, strip `Bearer ` prefix; **rejects** whole JSON blobs containing `access_token` |
| `assessAccessTokenJwtStructure` | **`eyJ` + exactly 3 non-empty dot segments** — **does not** base64-decode header/payload/signature |
| `Authorization` header | ``Bearer ${preflight.normalizedToken}`` — **no** further encoding |
| `scripts/validate-production-owner-token.mjs` | Same preflight; prints **metadata only** (`tokenLength`, `segmentCount`, …) |

**No accidental verifier-side transformation** explains a good browser token becoming bad on the wire. The gap is **local preflight is weaker than Supabase**.

Unit test fixture `SAMPLE_ACCESS_JWT` uses a third segment `sample-signature` that is **not valid base64url** — it still passes `assessAccessTokenJwtStructure` (`lib/verify-production-owner-readonly.test.mjs`). That matches Production behavior: **shape PASS, Supabase FAIL**.

### 8.3 Established cause vs ruled out

| Hypothesis | Verdict |
|------------|---------|
| **Truncated or corrupted `access_token` copy** (bad signature segment → illegal base64) | **Most likely — consistent with error text and P0b passing** |
| **`refresh_token` / 1-segment opaque** | **Unlikely** if `verify:production-owner-token-structure` reported `segmentCount: 3` |
| **`NEXT_PUBLIC_SUPABASE_ANON_KEY`** | **Unlikely** — anon JWT signatures are valid base64; `getUser` would not typically fail signature decode |
| **Expired session** | **Unlikely for this message** — Supabase usually returns expiry/invalid claim errors, not signature base64 decode |
| **Valid browser session, verifier bug** | **Ruled out** — same Bearer string is sent to all authenticated routes; no per-route mutation |
| **Sales/auth weaker than audio proved JWT** | **Misread** — `/api/audio` **does not require** auth for public catalog rows; invalid Bearer → empty viewer, song still streams (`resolveAudioPlaybackViewer` + `evaluateSongAudioPlaybackAccess`). **A1 PASS does not prove JWT validity.** |
| **L2 expected 403** | **Explained** — `requireAuthenticatedSalesUser` returns **401** when `resolveStrictRequestUserId` fails **before** `userId` mismatch → **403** (`docs/audits/phase-10r28-read-only-owner-verifier.md` §6). |

**Remaining uncertainty (only if structure script was skipped):** wrong field (`refresh_token`, provider token, or partial JSON string) with accidental three-dot shape — rare.

### 8.4 Expired vs malformed (without exposing token)

Run in **Firefox on Production** (metadata only — **do not** `console.log` the token):

```javascript
(async () => {
  const { data } = await globalThis.__mdb_desktop_supabase_client__.auth.getSession();
  const t = (data?.session?.access_token || "").trim();
  const parts = t.split(".");
  let payloadDecodable = false;
  let signatureDecodable = false;
  let expIso = null;
  let expired = null;
  try {
    const p = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const pad = p + "=".repeat((4 - (p.length % 4)) % 4);
    const { exp } = JSON.parse(atob(pad));
    payloadDecodable = true;
    if (typeof exp === "number") {
      expIso = new Date(exp * 1000).toISOString();
      expired = exp * 1000 <= Date.now() + 30_000;
    }
  } catch {}
  try {
    const s = parts[2].replace(/-/g, "+").replace(/_/g, "/");
    const pad = s + "=".repeat((4 - (s.length % 4)) % 4);
    atob(pad);
    signatureDecodable = true;
  } catch {}
  console.log({
    browserTokenLength: t.length,
    segmentCount: parts.length,
    payloadDecodable,
    signatureDecodable,
    expIso,
    expired,
  });
})();
```

Then compare **`browserTokenLength`** to **`tokenLength`** from `npm run verify:production-owner-token-structure` in the same run window. **Mismatch** confirms a bad handoff copy even when both show `segmentCount: 3`.

Terminal script mirrors the same metadata (`signatureDecodable`, `expired`, `payloadDecodable`, `expIso`) via `assessAccessTokenJwtMetadata` and exits **0** only when `handoffMetadataOk` (shape + decodable signature + not expired). Require **`signatureDecodable: true`** on **both** sides before any Production GET verifier run.

### 8.5 Safest correction (local only)

1. On Production, confirm **`signatureDecodable: true`** and **`expired: false`** in the console snippet above.
2. **Re-handoff** using **only** `getSession()`’s `access_token` — **not** manual substring from Storage unless Storage matches the same length as `browserTokenLength`.
3. Preferred transfer path (no chat, screenshots, files, history, logs):
   ```bash
   set +o history
   read -rs VERIFY_OWNER_ACCESS_TOKEN
   export VERIFY_OWNER_ACCESS_TOKEN
   echo
   set -o history
   ```
   Paste **once** at the prompt (right-click paste in terminal). Do **not** `export TOKEN=eyJ…` on the command line (history / truncation risk).
4. **`npm run verify:production-owner-token-structure`** — require `jwtStructureOk: true` and **`tokenLength` === `browserTokenLength`**.
5. Optional browser sanity: open **Sales** or **Licenses** in the same Firefox profile — if the UI loads inventory, the browser token is good; terminal copy must match that session.
6. **Only after** length/signature checks align, re-run **`npm run verify:production-owner-readonly`** (not done in this diagnosis pass).

**Future hardening (await approval):** extend structure validation to **base64url-decode all three segments** and report `signatureDecodable` / payload `exp` **without printing the token** — closes the P0b blind spot.

---

*End of Phase 10R.30 investigation.*