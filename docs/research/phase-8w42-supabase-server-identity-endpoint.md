# Phase 8W.42 — Safe server-side Supabase identity endpoint

**Route:** `GET /api/launch/supabase-server-identity`  
**Implementation:** `app/api/launch/supabase-server-identity/route.ts`  
**Logic:** `lib/supabase-launch-server-identity.ts`

**Boundaries:** Local code + mocked tests only. No deploy, no API smoke, no DB I/O, no commits in this phase.

---

## Contract

### Success (HTTP 200)

```json
{
  "ok": true,
  "serverProjectRef": "jzlegcbotqfzevtczwhx",
  "mode": "preview-staging",
  "deploymentTier": "preview"
}
```

(Example uses placeholder refs/modes for documentation; Production deployments return `serverProjectRef` `aehuszoadgqtbkxsliyy`, `mode` `production`, `deploymentTier` `production`.)

### Failure (HTTP 503)

```json
{
  "ok": false,
  "error": "configuration_invalid"
}
```

No error detail strings that echo env values or keys.

---

## Configuration source

| Layer | Function |
|-------|----------|
| Selection | `resolveServerSupabaseProjectSelection()` |
| Tier / surface | `describeSupabaseRuntimeIdentity()` |

Same resolver path as `getSupabaseServerClient()` → `readSupabaseProjectUrl()` / `readSupabaseServiceRoleKey()` used by `/api/user-profile`.

**Does not:** instantiate `@supabase/supabase-js`, query tables, or read user records.

---

## Fail-closed behavior

- Resolver or identity describe **throws** → 503, `ok: false`.
- Preview staging remains locked to **`jzlegcbotqfzevtczwhx`** via existing `assertPreviewStagingAllowed`.
- Production ref **`aehuszoadgqtbkxsliyy`** is reported only on valid **production** server selection — never as `mode: preview-staging`.
- Smoke consumer `parseServerIdentityPayload()` rejects Production ref even if HTTP 200.

---

## Tests

| Test file | Coverage |
|-----------|----------|
| `lib/supabase-launch-server-identity.test.mjs` | Staging payload, production payload (not staging mode), missing service key, JWT/project mismatch, no secret fields, route has no client/DB |
| `lib/staging-profile-privilege-smoke.test.mjs` | Smoke parser + mocked identity fetch (existing) |

Run:

```bash
node lib/supabase-launch-server-identity.test.mjs
node lib/staging-profile-privilege-smoke.test.mjs
```

---

## Deployment note

Endpoint exists in repo only until a Preview deployment includes this commit. API profile smoke remains blocked until then.