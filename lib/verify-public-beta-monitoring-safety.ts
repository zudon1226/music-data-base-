/**
 * Preflight, env diagnostics, and cleanup reporting for verify-public-beta-monitoring.mjs.
 * Default path is static-only; live mutations require explicit opt-in flags.
 */

import { SUPABASE_PROJECT_REF } from "@/lib/supabase-config-constants";
import { PREVIEW_STAGING_SUPABASE_PROJECT_REF } from "@/lib/supabase-config";
import { extractSupabaseProjectRefFromKey } from "@/lib/supabase-config";
import { extractSupabaseProjectRefFromUrl } from "@/lib/video-private-bucket-policy";

export const VERIFY_MONITORING_LIVE = "VERIFY_MONITORING_LIVE";
export const VERIFY_MONITORING_PRODUCTION_OK = "VERIFY_MONITORING_PRODUCTION_OK";
export const MONITORING_SERVER_IDENTITY_PATH = "/api/launch/supabase-server-identity";
export const PRODUCTION_MONITORING_APP_HOSTS = new Set([
    "www.digitalmusicdatabase.com",
    "digitalmusicdatabase.com",
]);

export type MonitoringEnv = Record<string, string | undefined>;

export function parseMonitoringTruthyFlag(raw: string | undefined) {
    const value = String(raw || "").trim().toLowerCase();
    return value === "1" || value === "true" || value === "yes";
}

export function mergeEnvWithDotLocal(processEnv: MonitoringEnv, dotLocalContent: string) {
    const env: MonitoringEnv = { ...processEnv };
    for (const line of dotLocalContent.split(/\r?\n/)) {
        const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
        if (!match) continue;
        env[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
    }
    return env;
}

export function resolveMonitoringBaseUrl(env: MonitoringEnv) {
    return String(env.VERIFY_BASE_URL || env.NEXT_PUBLIC_SITE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
}

export function resolveMonitoringBaseHost(baseUrl: string) {
    try {
        return new URL(baseUrl).hostname.toLowerCase();
    } catch {
        return "";
    }
}

function maskSecret(value: string | undefined) {
    const v = String(value || "").trim();
    if (!v) return "(unset)";
    if (v.length <= 8) return "[redacted:short]";
    return `[redacted len=${v.length}]`;
}

export function buildRedactedMonitoringDiagnostics(env: MonitoringEnv, baseUrl: string) {
    const supabaseUrl = String(env.NEXT_PUBLIC_SUPABASE_URL || "");
    const refFromUrl = extractSupabaseProjectRefFromUrl(supabaseUrl);
    const refFromAnon = extractSupabaseProjectRefFromKey(String(env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""));
    const host = resolveMonitoringBaseHost(baseUrl);
    return {
        liveOptIn: parseMonitoringTruthyFlag(env[VERIFY_MONITORING_LIVE]),
        productionOk: parseMonitoringTruthyFlag(env[VERIFY_MONITORING_PRODUCTION_OK]),
        supabaseUrlHost: refFromUrl ? `${refFromUrl}.supabase.co` : "(unparsed)",
        supabaseProjectRefFromUrl: refFromUrl || "(none)",
        supabaseProjectRefFromAnonKey: refFromAnon || "(none)",
        verifyBaseUrl: baseUrl,
        verifyBaseHost: host || "(invalid)",
        nextPublicSiteUrl: String(env.NEXT_PUBLIC_SITE_URL || "(unset)").replace(/^https?:\/\//, "").split("/")[0] || "(unset)",
        anonKey: maskSecret(env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
        serviceRoleKey: maskSecret(env.SUPABASE_SERVICE_ROLE_KEY),
    };
}

export type LiveMonitoringGateResult = {
    allowLive: boolean;
    blockReasons: string[];
    diagnostics: ReturnType<typeof buildRedactedMonitoringDiagnostics>;
    targetsProduction: boolean;
};

export function assessLiveMonitoringGate(env: MonitoringEnv): LiveMonitoringGateResult {
    const baseUrl = resolveMonitoringBaseUrl(env);
    const diagnostics = buildRedactedMonitoringDiagnostics(env, baseUrl);
    const blockReasons: string[] = [];

    if (!parseMonitoringTruthyFlag(env[VERIFY_MONITORING_LIVE])) {
        blockReasons.push(`live block disabled — set ${VERIFY_MONITORING_LIVE}=1 to opt in`);
    }

    const url = String(env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
    const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
    const anonKey = String(env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
    if (parseMonitoringTruthyFlag(env[VERIFY_MONITORING_LIVE])) {
        if (!url || !serviceKey || !anonKey) {
            blockReasons.push("Supabase URL/anon/service keys incomplete");
        }
    }

    const refFromUrl = extractSupabaseProjectRefFromUrl(url);
    const refFromAnon = extractSupabaseProjectRefFromKey(anonKey);
    if (refFromUrl && refFromAnon && refFromUrl !== refFromAnon) {
        blockReasons.push(`split-brain: URL ref ${refFromUrl} != anon key ref ${refFromAnon}`);
    }

    if (parseMonitoringTruthyFlag(env[VERIFY_MONITORING_LIVE]) && refFromUrl === SUPABASE_PROJECT_REF) {
        if (!refFromAnon || refFromAnon !== SUPABASE_PROJECT_REF) {
            blockReasons.push(
                "Production Supabase URL requires verifiable matching anon key ref (fail-closed when JWT ref missing or mismatched)",
            );
        }
    }

    const effectiveRef = refFromUrl || refFromAnon;
    const host = resolveMonitoringBaseHost(baseUrl);
    const targetsProduction = effectiveRef === SUPABASE_PROJECT_REF;
    const targetsStaging = effectiveRef === PREVIEW_STAGING_SUPABASE_PROJECT_REF;
    const baseIsProductionHost = PRODUCTION_MONITORING_APP_HOSTS.has(host);
    const baseIsLocal = host === "127.0.0.1" || host === "localhost" || host === "";

    if (parseMonitoringTruthyFlag(env[VERIFY_MONITORING_LIVE]) && effectiveRef) {
        if (targetsProduction && !parseMonitoringTruthyFlag(env[VERIFY_MONITORING_PRODUCTION_OK])) {
            blockReasons.push(
                `Production project ${SUPABASE_PROJECT_REF} requires ${VERIFY_MONITORING_PRODUCTION_OK}=1 before mutations`,
            );
        }
        if (targetsProduction && !env.VERIFY_BASE_URL?.trim()) {
            blockReasons.push("Production mutations require explicit VERIFY_BASE_URL (not NEXT_PUBLIC_SITE_URL fallback alone)");
        }
        if (targetsProduction && baseIsLocal) {
            blockReasons.push("Production Supabase ref with localhost VERIFY_BASE_URL — ambiguous");
        }
        if (baseIsProductionHost && !targetsProduction) {
            blockReasons.push(`VERIFY_BASE_URL host ${host} is Production app but Supabase ref is not ${SUPABASE_PROJECT_REF}`);
        }
        if (targetsProduction && !baseIsProductionHost && !baseIsLocal) {
            blockReasons.push(`Production Supabase ref requires VERIFY_BASE_URL on ${[...PRODUCTION_MONITORING_APP_HOSTS].join(" or ")}`);
        }
        const siteHost = resolveMonitoringBaseHost(String(env.NEXT_PUBLIC_SITE_URL || ""));
        if (
            env.VERIFY_BASE_URL?.trim()
            && env.NEXT_PUBLIC_SITE_URL?.trim()
            && siteHost
            && siteHost !== host
        ) {
            blockReasons.push(`split-brain: VERIFY_BASE_URL host ${host} != NEXT_PUBLIC_SITE_URL host ${siteHost}`);
        }
        if (targetsStaging && parseMonitoringTruthyFlag(env[VERIFY_MONITORING_PRODUCTION_OK])) {
            blockReasons.push("VERIFY_MONITORING_PRODUCTION_OK set but Supabase ref is staging — refuse");
        }
    }

    const allowLive = parseMonitoringTruthyFlag(env[VERIFY_MONITORING_LIVE]) && blockReasons.length === 0;

    return {
        allowLive,
        blockReasons,
        diagnostics,
        targetsProduction,
    };
}

export function expectedMonitoringSupabaseRef(env: MonitoringEnv) {
    const url = String(env.NEXT_PUBLIC_SUPABASE_URL || "");
    const refFromUrl = extractSupabaseProjectRefFromUrl(url);
    const refFromAnon = extractSupabaseProjectRefFromKey(String(env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""));
    return refFromUrl || refFromAnon;
}

export function validateMonitoringServerIdentityPayload(
    payload: unknown,
    expectedRef: string,
) {
    const expected = String(expectedRef || "").trim();
    if (!expected) {
        return { ok: false as const, detail: "no expected Supabase project ref from env" };
    }
    const body = (payload && typeof payload === "object" ? payload : {}) as {
        ok?: boolean;
        serverProjectRef?: string;
        error?: string;
    };
    if (body.ok === false) {
        return { ok: false as const, detail: String(body.error || "identity ok:false") };
    }
    const serverRef = String(body.serverProjectRef || "").trim();
    if (!serverRef) {
        return { ok: false as const, detail: "missing serverProjectRef in identity response" };
    }
    if (serverRef !== expected) {
        return {
            ok: false as const,
            detail: `identity serverProjectRef ${serverRef} != env expected ${expected}`,
            serverProjectRef: serverRef,
        };
    }
    return { ok: true as const, detail: serverRef, serverProjectRef: serverRef };
}

export type MonitoringIdentityFetchResult = {
    httpOk: boolean;
    status: number;
    payload: unknown;
    transportError?: string;
};

export async function fetchMonitoringServerIdentity(
    baseUrl: string,
    fetchImpl: typeof fetch,
): Promise<MonitoringIdentityFetchResult> {
    const url = `${String(baseUrl || "").replace(/\/$/, "")}${MONITORING_SERVER_IDENTITY_PATH}`;
    try {
        const response = await fetchImpl(url, { method: "GET", signal: AbortSignal.timeout(5000) });
        const payload = await response.json().catch(() => ({}));
        return { httpOk: response.ok, status: response.status, payload };
    }
    catch (error) {
        return {
            httpOk: false,
            status: 0,
            payload: {},
            transportError: error instanceof Error ? error.message : String(error),
        };
    }
}

export async function verifyMonitoringServerIdentityBeforeMutation(input: {
    baseUrl: string;
    expectedRef: string;
    fetchImpl: typeof fetch;
}) {
    const fetched = await fetchMonitoringServerIdentity(input.baseUrl, input.fetchImpl);
    if (fetched.transportError) {
        return { ok: false as const, detail: `identity fetch failed: ${fetched.transportError}` };
    }
    if (!fetched.httpOk || fetched.status >= 500) {
        return {
            ok: false as const,
            detail: `identity HTTP ${fetched.status || "error"}`,
            status: fetched.status,
        };
    }
    const validated = validateMonitoringServerIdentityPayload(fetched.payload, input.expectedRef);
    if (!validated.ok) {
        return { ok: false as const, detail: validated.detail, status: fetched.status };
    }
    return { ok: true as const, detail: validated.detail, serverProjectRef: validated.serverProjectRef };
}

type ProfileAdminClient = {
    from: (table: string) => {
        upsert: (
            rows: Record<string, unknown>[],
            options: { onConflict: string },
        ) => Promise<{ error: { message?: string } | null }>;
        delete: () => {
            eq: (column: string, value: string) => Promise<{ error: { message?: string } | null }>;
        };
    };
};

export async function upsertMonitoringProbeProfiles(
    admin: ProfileAdminClient,
    userIds: string[],
): Promise<{ ok: boolean; steps: CleanupStepResult[] }> {
    const steps: CleanupStepResult[] = [];
    if (userIds.length < 2) {
        steps.push({ step: "profiles upsert probe users", ok: false, detail: "expected 2 user ids" });
        return { ok: false, steps };
    }
    const { error } = await admin.from("profiles").upsert([
        { id: userIds[0], user_id: userIds[0], account_type: "listener", display_name: "Mon Listener" },
        { id: userIds[1], user_id: userIds[1], account_type: "artist", display_name: "Mon Artist" },
    ], { onConflict: "user_id" });
    steps.push({
        step: "profiles upsert probe users",
        ok: !error,
        detail: error?.message || `users=${userIds.length}`,
    });
    return { ok: !error, steps };
}

export type CleanupStepResult = {
    step: string;
    ok: boolean;
    detail: string;
};

export type MonitoringCleanupReport = {
    ok: boolean;
    steps: CleanupStepResult[];
};

type MinimalAdminClient = {
    from: (table: string) => {
        delete: () => {
            in: (column: string, values: string[]) => Promise<{ error: { message?: string } | null }>;
            eq: (column: string, value: string) => Promise<{ error: { message?: string } | null }>;
        };
    };
    auth: {
        admin: {
            deleteUser: (id: string) => Promise<{ error: { message?: string } | null }>;
        };
    };
};

export async function runMonitoringProbeCleanup(
    admin: MinimalAdminClient,
    input: { createdErrorIds: string[]; createdUserIds: string[] },
): Promise<MonitoringCleanupReport> {
    const steps: CleanupStepResult[] = [];

    if (input.createdErrorIds.length) {
        const { error } = await admin.from("platform_errors").delete().in("id", input.createdErrorIds);
        steps.push({
            step: "delete platform_errors by id",
            ok: !error,
            detail: error?.message || `ids=${input.createdErrorIds.length}`,
        });
    }

    for (const userId of input.createdUserIds) {
        const errDel = await admin.from("platform_errors").delete().eq("user_id", userId);
        steps.push({
            step: `delete platform_errors for user ${userId.slice(0, 8)}…`,
            ok: !errDel.error,
            detail: errDel.error?.message || "ok",
        });
        const profileDel = await admin.from("profiles").delete().eq("id", userId);
        steps.push({
            step: `delete profiles row ${userId.slice(0, 8)}…`,
            ok: !profileDel.error,
            detail: profileDel.error?.message || "ok",
        });
        const userDel = await admin.auth.admin.deleteUser(userId);
        steps.push({
            step: `delete auth user ${userId.slice(0, 8)}…`,
            ok: !userDel.error,
            detail: userDel.error?.message || "ok",
        });
    }

    return { ok: steps.every((step) => step.ok), steps };
}

export const ORPHAN_PROBE_INSPECTION_SQL = `-- Read-only orphan inspection (Supabase SQL editor, correct project only)
SELECT 'platform_errors' AS src, id::text, user_id::text AS uid, action, created_at
FROM public.platform_errors
WHERE action IN ('verify-upload', 'verify-direct')
   OR user_id IN (SELECT id FROM auth.users WHERE email LIKE 'mdb-mon-%@probe.local')
UNION ALL
SELECT 'profiles', id::text, user_id::text, account_type, created_at
FROM public.profiles
WHERE id IN (SELECT id FROM auth.users WHERE email LIKE 'mdb-mon-%@probe.local')
LIMIT 50;`;