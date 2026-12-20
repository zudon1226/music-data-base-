# Phase 8W.41 — Server-side staging API identity (read-only preparation)

**Preview origin (8W.40):** `https://music-data-base-cnnxq5gqf-zudon1226-5137s-projects.vercel.app`  
**Staging Supabase ref:** `jzlegcbotqfzevtczwhx`  
**Production ref:** `aehuszoadgqtbkxsliyy`

**Boundaries:** No live API smoke, no `/api/user-profile`, no DB access, no deploy, no new route committed unless owner approves in a follow-up phase.

---

## 1. Server-side configuration path for `/api/user-profile`

| Step | Code |
|------|------|
| Route handler | `app/api/user-profile/route.ts` → `getSupabaseServerClient()` |
| Factory | `lib/server-supabase.ts` → `readSupabaseProjectUrl()` + `readSupabaseServiceRoleKey()` |
| URL selection | `lib/supabase-config.ts` → `readSupabaseProjectUrl()` → `resolveActiveSupabaseProjectUrl()` |
| Server resolver | `resolveSupabaseProjectSelection()` → **`resolveServerSupabaseProjectSelection()`** on Node (not browser) |
| Preview staging | Requires `VERCEL_ENV=preview` (or non-production tier), **both** `MDB_PREVIEW_SUPABASE_ENABLED` and `NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED`, staging `NEXT_PUBLIC_SUPABASE_URL`, JWT ref match on anon + service_role keys; locked to `PREVIEW_STAGING_SUPABASE_PROJECT_REF` |

**Conclusion:** Profile API database access uses **server** resolver + **service_role** key validation against the **selected** `projectRef`. Browser bundle / `resolveBrowserSupabaseProjectSelection()` is **not** authoritative for `/api/user-profile`.

---

## 2. Existing identity endpoints

| Endpoint | Returns project ref? | Touches DB? | Suitable? |
|----------|----------------------|-------------|-----------|
| `GET /api/launch/status` | No (boolean env flags only) | **Yes** (table/bucket probes) | **No** |
| `GET /api/discovery` | No | No | **No** |
| `describeSupabaseRuntimeIdentity()` (lib) | Yes (server-safe fields) | No | **Source for proposed route** |

**No existing HTTP endpoint** exposes the **same server `projectRef`** as `getSupabaseServerClient()` without side effects.

---

## 3. Proposed minimal route (not created/deployed in 8W.41)

**Path:** `GET /api/launch/supabase-server-identity`  
**Constant in smoke core:** `STAGING_PROFILE_PRIV_SMOKE_SERVER_IDENTITY_PATH`

```typescript
// app/api/launch/supabase-server-identity/route.ts (proposed)
import { NextResponse } from "next/server";
import {
    describeSupabaseRuntimeIdentity,
    resolveServerSupabaseProjectSelection,
} from "@/lib/supabase-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
    try {
        const selection = resolveServerSupabaseProjectSelection();
        const identity = describeSupabaseRuntimeIdentity();
        return NextResponse.json({
            ok: true,
            serverProjectRef: selection.projectRef,
            mode: selection.mode,
            deploymentTier: identity.deploymentTier,
            projectHost: identity.projectHost,
            runtimeSurface: "server",
        });
    }
    catch {
        return NextResponse.json({ ok: false, error: "configuration_invalid" }, { status: 503 });
    }
}
```

**Safety:** No secrets, keys, or full env dumps; no user-table access; read-only configuration resolution only.

---

## 4. Smoke runner identity design (implemented in core + script)

| Requirement | Implementation |
|-------------|------------------|
| Exact approved Preview origin | `resolveApprovedPreviewOrigin()` default 8W.40 URL; override via `MDB_STAGING_PROFILE_PRIV_SMOKE_APPROVED_PREVIEW_URL` |
| No foreign redirect | `fetchWithSameOriginRedirectGuard()` |
| **Server identity (required for API)** | `verifyStagingApiServerIdentity()` → proposed JSON endpoint |
| Reject Production ref | `parseServerIdentityPayload()` |
| Client bundle (supplementary) | `verifyStagingClientBundleIdentitySupplementary()` — **does not** authorize API alone |
| Mismatch | `assertServerAndClientIdentityAligned()` |
| API blocked without server identity | Runner sets `verifiedApiBase` only after server identity passes |

**Note:** API smoke against the 8W.40 Preview will **fail closed** until the proposed route is **deployed** to that Preview.

---

## 5. Preview deployment SHA provenance

| Source | Result |
|--------|--------|
| `vercel inspect music-data-base-cnnxq5gqf-… --json` | **No** `githubCommitSha` / branch in CLI output (prebuilt deployment) |
| Local `git HEAD` | `5bee84e` — **does not prove** Preview deployment source |

**Gap unresolved** — confirm SHA in Vercel dashboard “Source” for `dpl_8hEXniZJFv6cLSpiJRm3MpFaVK3T`.

---

## 6. Phase 8W.41 confirmation

No live smoke, no `/api/user-profile`, no Supabase connections, no user/profile mutations, no deploy/commits.