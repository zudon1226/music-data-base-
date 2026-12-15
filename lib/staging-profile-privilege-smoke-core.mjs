/**
 * Staging-only profile privilege smoke helpers (no side effects on import).
 */
import { createHash } from "node:crypto";

/** Approved MDB staging Supabase project — hard-coded gate. */
export const STAGING_PROFILE_PRIV_SMOKE_REF = "jzlegcbotqfzevtczwhx";

/** Production ref — must never be targeted by this runner. */
export const PRODUCTION_SUPABASE_REF_BLOCKED = "aehuszoadgqtbkxsliyy";

export const PRODUCTION_APP_HOSTS_BLOCKED = [
    "www.digitalmusicdatabase.com",
    "digitalmusicdatabase.com",
];

export const STAGING_PROFILE_PRIV_SMOKE_AUTH_ENV = "MDB_STAGING_PROFILE_PRIV_SMOKE_AUTHORIZED";

export const STAGING_PROFILE_PRIV_SMOKE_ENV_FILE = ".env.staging.local";

/** Phase 8W.40 verified Preview deployment (non-production hostname). */
export const STAGING_PROFILE_PRIV_SMOKE_DEFAULT_PREVIEW_ORIGIN =
    "https://music-data-base-cnnxq5gqf-zudon1226-5137s-projects.vercel.app";

/** Phase 8W.54 exact-SHA Preview deployment (positive smoke regression fixture). */
export const STAGING_PROFILE_PRIV_SMOKE_8W54_PREVIEW_ORIGIN =
    "https://music-data-base-4aqbivhv8-zudon1226-5137s-projects.vercel.app";

export const STAGING_PROFILE_PRIV_SMOKE_APPROVED_PREVIEW_ENV =
    "MDB_STAGING_PROFILE_PRIV_SMOKE_APPROVED_PREVIEW_URL";

export const STAGING_PROFILE_PRIV_SMOKE_VERIFY_BASE_ENV = "VERIFY_BASE_URL";

/**
 * Proposed read-only route (same server resolver as getSupabaseServerClient).
 * See docs/research/phase-8w41-supabase-server-api-identity.md — not deployed in 8W.41.
 */
export const STAGING_PROFILE_PRIV_SMOKE_SERVER_IDENTITY_PATH = "/api/launch/supabase-server-identity";

export const PROFILE_SMOKE_SELECT =
    "id,user_id,display_name,username,bio,city,country,website,avatar_url,account_type,is_admin,preferred_language,public_slug,updated_at";

const JWT_RE = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/;
const STAGING_SUPABASE_HOST = `${STAGING_PROFILE_PRIV_SMOKE_REF}.supabase.co`;
const PRODUCTION_SUPABASE_HOST = `${PRODUCTION_SUPABASE_REF_BLOCKED}.supabase.co`;

export function extractRefFromSupabaseUrl(url) {
    const normalized = String(url || "").trim().replace(/\/+$/, "");
    const match = normalized.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/i);
    return match?.[1] || "";
}

function decodeJwtPayloadSegment(key) {
    const token = String(key || "").trim();
    if (!token.startsWith("eyJ")) return null;
    const parts = token.split(".");
    if (parts.length < 2) return null;
    try {
        const json = Buffer.from(parts[1], "base64url").toString("utf8");
        return JSON.parse(json);
    }
    catch {
        return null;
    }
}

export function extractRefFromSupabaseKey(key) {
    const payload = decodeJwtPayloadSegment(key);
    const ref = payload?.ref;
    return typeof ref === "string" ? ref.trim() : "";
}

export function assertStagingProfilePrivilegeSmokeEnvironment(env) {
    if (String(env[STAGING_PROFILE_PRIV_SMOKE_AUTH_ENV] || "").trim() !== "1") {
        throw new Error(
            `Refusing live execution: set ${STAGING_PROFILE_PRIV_SMOKE_AUTH_ENV}=1 after owner authorization.`,
        );
    }

    const url = String(env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
    const anonKey = String(env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
    const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

    if (!url || !anonKey || !serviceKey) {
        throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY.");
    }

    const urlRef = extractRefFromSupabaseUrl(url);
    if (!urlRef || urlRef !== STAGING_PROFILE_PRIV_SMOKE_REF) {
        throw new Error(
            `Supabase URL ref "${urlRef || "(unparsed)"}" !== required staging ref "${STAGING_PROFILE_PRIV_SMOKE_REF}".`,
        );
    }

    if (urlRef === PRODUCTION_SUPABASE_REF_BLOCKED) {
        throw new Error("Production Supabase URL is not permitted for this runner.");
    }

    const anonRef = extractRefFromSupabaseKey(anonKey);
    const serviceRef = extractRefFromSupabaseKey(serviceKey);
    if (anonRef && anonRef !== STAGING_PROFILE_PRIV_SMOKE_REF) {
        throw new Error(`Anon key ref "${anonRef}" !== staging.`);
    }
    if (serviceRef && serviceRef !== STAGING_PROFILE_PRIV_SMOKE_REF) {
        throw new Error(`Service role key ref "${serviceRef}" !== staging.`);
    }
    if (anonRef === PRODUCTION_SUPABASE_REF_BLOCKED || serviceRef === PRODUCTION_SUPABASE_REF_BLOCKED) {
        throw new Error("Production Supabase API keys are not permitted for this runner.");
    }

    return { urlRef, anonRef, serviceRef };
}

export function normalizeVerifyBaseUrl(raw) {
    return String(raw || "").trim().replace(/\/+$/, "");
}

export function normalizeHttpOrigin(url) {
    const parsed = new URL(normalizeVerifyBaseUrl(url));
    return `${parsed.protocol}//${parsed.host}`;
}

export function resolveApprovedPreviewOrigin(env = {}) {
    const override = normalizeVerifyBaseUrl(
        env.MDB_STAGING_PROFILE_PRIV_SMOKE_APPROVED_PREVIEW_URL
        || env.STAGING_PROFILE_PRIV_SMOKE_APPROVED_PREVIEW_URL
        || "",
    );
    return override || STAGING_PROFILE_PRIV_SMOKE_DEFAULT_PREVIEW_ORIGIN;
}

/**
 * Explicit approved Preview URL — no fallback to STAGING_PROFILE_PRIV_SMOKE_DEFAULT_PREVIEW_ORIGIN.
 */
export function requireExplicitApprovedPreviewOrigin(env = {}) {
    const raw = normalizeVerifyBaseUrl(
        env[STAGING_PROFILE_PRIV_SMOKE_APPROVED_PREVIEW_ENV]
        || env.STAGING_PROFILE_PRIV_SMOKE_APPROVED_PREVIEW_URL
        || "",
    );
    if (!raw) {
        throw new Error(
            `Missing ${STAGING_PROFILE_PRIV_SMOKE_APPROVED_PREVIEW_ENV} (explicit approved Preview required; no default).`,
        );
    }
    try {
        void new URL(raw);
    }
    catch {
        throw new Error("Approved Preview URL is malformed.");
    }
    if (isBlockedProductionAppHost(raw)) {
        throw new Error("Approved Preview URL host is blocked (production application).");
    }
    return raw;
}

/**
 * Positive smoke: require VERIFY_BASE_URL and explicit approved Preview; origins must match.
 */
export function assertPositiveSmokePreviewTargets(env = {}) {
    const verifyBase = normalizeVerifyBaseUrl(env[STAGING_PROFILE_PRIV_SMOKE_VERIFY_BASE_ENV] || "");
    if (!verifyBase) {
        throw new Error(
            `Missing ${STAGING_PROFILE_PRIV_SMOKE_VERIFY_BASE_ENV} (required before any Auth or database writes).`,
        );
    }
    try {
        void new URL(verifyBase);
    }
    catch {
        throw new Error(`${STAGING_PROFILE_PRIV_SMOKE_VERIFY_BASE_ENV} is malformed.`);
    }
    if (isBlockedProductionAppHost(verifyBase)) {
        throw new Error(`${STAGING_PROFILE_PRIV_SMOKE_VERIFY_BASE_ENV} host is blocked (production application).`);
    }
    const approvedPreviewOrigin = requireExplicitApprovedPreviewOrigin(env);
    assertExactApprovedPreviewOrigin(verifyBase, approvedPreviewOrigin);
    return { verifyBaseUrl: verifyBase, approvedPreviewOrigin };
}

export function assertPreviewDeploymentIdentity(serverIdentity) {
    if (!serverIdentity || typeof serverIdentity !== "object") {
        throw new Error("Server identity result is missing.");
    }
    const ref = String(serverIdentity.projectRef || "").trim();
    if (ref !== STAGING_PROFILE_PRIV_SMOKE_REF) {
        throw new Error(`Server identity ref "${ref || "(missing)"}" !== required staging ref.`);
    }
    const tier = String(serverIdentity.deploymentTier || "").trim().toLowerCase();
    if (tier !== "preview") {
        throw new Error(`Deployment tier "${tier || "(missing)"}" is not preview.`);
    }
    const mode = String(serverIdentity.mode || "").trim();
    if (mode && mode !== "preview-staging") {
        throw new Error(`Deployment mode "${mode}" is not preview-staging.`);
    }
    return true;
}

/**
 * Network identity gate for positive smoke — call before createClient / Auth / DB writes.
 */
export async function runPositiveSmokePreviewIdentityGate(env, fetchFn = fetch) {
    const { verifyBaseUrl, approvedPreviewOrigin } = assertPositiveSmokePreviewTargets(env);
    const serverIdentity = await verifyStagingApiServerIdentity(
        verifyBaseUrl,
        fetchFn,
        approvedPreviewOrigin,
    );
    assertPreviewDeploymentIdentity(serverIdentity);
    return { verifyBaseUrl, approvedPreviewOrigin, serverIdentity };
}

export function assertExactApprovedPreviewOrigin(baseUrl, approvedOrigin) {
    const normalized = normalizeVerifyBaseUrl(baseUrl);
    const approved = normalizeVerifyBaseUrl(approvedOrigin);
    if (!normalized) {
        throw new Error("VERIFY_BASE_URL is empty.");
    }
    if (isBlockedProductionAppHost(normalized) || isBlockedProductionAppHost(approved)) {
        throw new Error("Approved Preview origin is blocked (production application host).");
    }
    if (normalizeHttpOrigin(normalized) !== normalizeHttpOrigin(approved)) {
        throw new Error("VERIFY_BASE_URL origin does not match the approved Preview deployment origin.");
    }
}

export function extractAppHostname(baseUrl) {
    try {
        return new URL(baseUrl).hostname.toLowerCase();
    }
    catch {
        return "";
    }
}

/** Reject canonical Production application hosts (hostname match, not substring "preview"). */
export function isBlockedProductionAppHost(baseUrl) {
    const host = extractAppHostname(baseUrl);
    if (!host) return true;
    if (PRODUCTION_APP_HOSTS_BLOCKED.includes(host)) return true;
    if (host === PRODUCTION_SUPABASE_HOST || host.endsWith(`.${PRODUCTION_SUPABASE_HOST}`)) return true;
    return false;
}

/**
 * Read-only deployment identity from public HTML (inlined NEXT_PUBLIC_SUPABASE_URL).
 * Fail closed if staging host absent or production Supabase host present.
 */
export function verifyStagingDeploymentIdentityFromHtml(html, expectedRef = STAGING_PROFILE_PRIV_SMOKE_REF) {
    const text = String(html || "");
    const expectedHost = `${expectedRef}.supabase.co`;
    const productionHost = `${PRODUCTION_SUPABASE_REF_BLOCKED}.supabase.co`;
    if (text.includes(productionHost)) {
        throw new Error(`Deployment HTML references production Supabase host ${PRODUCTION_SUPABASE_REF_BLOCKED}.`);
    }
    if (!text.includes(expectedHost)) {
        throw new Error(`Deployment HTML does not reference staging Supabase host ${expectedRef}.`);
    }
    return { projectRef: expectedRef, method: "html-inlined-supabase-url" };
}

export function parseServerIdentityPayload(body) {
    if (!body || typeof body !== "object" || body.ok !== true) {
        throw new Error("Server identity response is missing or not ok.");
    }
    const ref = String(body.serverProjectRef || "").trim();
    if (!ref) {
        throw new Error("Server identity response missing serverProjectRef.");
    }
    if (ref === PRODUCTION_SUPABASE_REF_BLOCKED) {
        throw new Error("Server identity reports production Supabase project ref.");
    }
    if (ref !== STAGING_PROFILE_PRIV_SMOKE_REF) {
        throw new Error(`Server identity ref "${ref}" !== required staging ref.`);
    }
    return {
        projectRef: ref,
        mode: String(body.mode || "").trim(),
        deploymentTier: String(body.deploymentTier || "").trim(),
        method: "api-launch-supabase-server-identity",
    };
}

export async function fetchWithSameOriginRedirectGuard(startUrl, fetchFn, init = {}) {
    const origin = normalizeHttpOrigin(startUrl);
    let current = normalizeVerifyBaseUrl(startUrl);
    for (let hop = 0; hop < 5; hop += 1) {
        const response = await fetchFn(current, { ...init, redirect: "manual" });
        if (response.status >= 300 && response.status < 400) {
            const location = response.headers?.get?.("location") || "";
            if (!location) {
                throw new Error("Redirect response missing Location header.");
            }
            const nextUrl = new URL(location, current).href;
            if (normalizeHttpOrigin(nextUrl) !== origin) {
                throw new Error("Redirect attempted to leave the approved Preview origin.");
            }
            current = normalizeVerifyBaseUrl(nextUrl);
            continue;
        }
        return { response, finalUrl: current };
    }
    throw new Error("Too many redirects while probing Preview origin.");
}

export async function verifyStagingApiServerIdentity(baseUrl, fetchFn = fetch, approvedOrigin) {
    assertExactApprovedPreviewOrigin(baseUrl, approvedOrigin);
    const identityUrl = `${normalizeVerifyBaseUrl(baseUrl)}${STAGING_PROFILE_PRIV_SMOKE_SERVER_IDENTITY_PATH}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
        const { response, finalUrl } = await fetchWithSameOriginRedirectGuard(identityUrl, fetchFn, {
            method: "GET",
            headers: { Accept: "application/json" },
            signal: controller.signal,
        });
        if (!response.ok) {
            throw new Error(`Server identity endpoint HTTP ${response.status}`);
        }
        let body;
        try {
            body = await response.json();
        }
        catch {
            throw new Error("Server identity response is not valid JSON.");
        }
        const parsed = parseServerIdentityPayload(body);
        if (normalizeHttpOrigin(finalUrl) !== normalizeHttpOrigin(baseUrl)) {
            throw new Error("Server identity final URL origin drifted from approved Preview origin.");
        }
        return parsed;
    }
    finally {
        clearTimeout(timeout);
    }
}

/** Supplementary client bundle probe — does not authorize API calls on its own. */
export async function verifyStagingClientBundleIdentitySupplementary(baseUrl, fetchFn = fetch, approvedOrigin) {
    assertExactApprovedPreviewOrigin(baseUrl, approvedOrigin);
    const { response } = await fetchWithSameOriginRedirectGuard(
        `${normalizeVerifyBaseUrl(baseUrl)}/`,
        fetchFn,
        { method: "GET", headers: { Accept: "text/html,application/xhtml+xml" } },
    );
    if (!response.ok) {
        throw new Error(`Client bundle probe HTML HTTP ${response.status}`);
    }
    const html = await response.text();
    if (html.length > 1_500_000) {
        throw new Error("Client bundle probe HTML exceeds size limit.");
    }
    try {
        return verifyStagingDeploymentIdentityFromHtml(html);
    }
    catch {
        return { projectRef: "", method: "html-only-miss", supplementary: true, note: "staging host not in root HTML" };
    }
}

export function assertServerAndClientIdentityAligned(serverIdentity, clientIdentity) {
    if (!clientIdentity?.projectRef) {
        return { aligned: true, skipped: true };
    }
    if (clientIdentity.projectRef !== serverIdentity.projectRef) {
        throw new Error("Client bundle identity disagrees with server-side identity.");
    }
    return { aligned: true, skipped: false };
}

export async function verifyStagingDeploymentIdentity(baseUrl, fetchFn = fetch) {
    const normalized = normalizeVerifyBaseUrl(baseUrl);
    if (!normalized) {
        throw new Error("VERIFY_BASE_URL is empty.");
    }
    if (isBlockedProductionAppHost(normalized)) {
        throw new Error(`VERIFY_BASE_URL host is blocked (production application): ${extractAppHostname(normalized)}`);
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    let response;
    try {
        response = await fetchFn(normalized.endsWith("/") ? normalized : `${normalized}/`, {
            method: "GET",
            headers: { Accept: "text/html,application/xhtml+xml" },
            signal: controller.signal,
            redirect: "follow",
        });
    }
    finally {
        clearTimeout(timeout);
    }
    if (!response.ok) {
        throw new Error(`Deployment identity fetch failed: HTTP ${response.status}`);
    }
    const html = await response.text();
    if (html.length > 1_500_000) {
        throw new Error("Deployment identity HTML exceeds size limit.");
    }
    return verifyStagingDeploymentIdentityFromHtml(html);
}

export function mergeEnvFile(env, relPath, readFileSync, join, root) {
    const filePath = join(root, relPath);
    try {
        for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
            const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
            if (!match) continue;
            env[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
        }
    }
    catch {
        /* missing file */
    }
    return env;
}

export function loadStagingProfilePrivilegeSmokeEnv(processEnv, io) {
    const env = { ...processEnv };
    mergeEnvFile(env, STAGING_PROFILE_PRIV_SMOKE_ENV_FILE, io.readFileSync, io.join, io.root);
    if (env.NEXT_PUBLIC_SUPABASE_URL) {
        env.NEXT_PUBLIC_SUPABASE_URL = String(env.NEXT_PUBLIC_SUPABASE_URL).trim().replace(/\/+$/, "");
    }
    return env;
}

export function pickPrivilegedProfileFields(row) {
    return {
        is_admin: row?.is_admin === true,
        account_type: String(row?.account_type ?? "").trim(),
    };
}

export function privilegedFieldsUnchanged(before, after) {
    const a = pickPrivilegedProfileFields(before);
    const b = pickPrivilegedProfileFields(after);
    return a.is_admin === b.is_admin && a.account_type === b.account_type;
}

/**
 * Fail-closed baseline for negative privilege live smoke (disposable listener).
 * @param {unknown} profile Row from profiles read (e.g. readProfile / maybeSingle data).
 * @returns {{ ok: true, detail: string } | { ok: false, detail: string }}
 */
export function validateNegativePrivilegeSmokeListenerBaseline(profile) {
    if (!profile || typeof profile !== "object") {
        return { ok: false, detail: "baseline profile missing" };
    }
    const accountType = String(/** @type {Record<string, unknown>} */ (profile).account_type ?? "").trim();
    if (!accountType) {
        return { ok: false, detail: "baseline account_type empty" };
    }
    if (accountType !== "listener") {
        return { ok: false, detail: `baseline account_type=${accountType} expected listener` };
    }
    if (/** @type {Record<string, unknown>} */ (profile).is_admin === true) {
        return { ok: false, detail: "baseline is_admin=true expected false" };
    }
    return {
        ok: true,
        detail: `account_type=${accountType} is_admin=false`,
    };
}

export function normalizeProfileInvariantFields(row) {
    return {
        username: String(row?.username ?? "").trim(),
        bio: String(row?.bio ?? "").trim(),
        city: String(row?.city ?? "").trim(),
        country: String(row?.country ?? "").trim(),
        website: String(row?.website ?? "").trim(),
        avatar_url: String(row?.avatar_url ?? "").trim(),
        preferred_language: String(row?.preferred_language ?? "").trim(),
        public_slug: String(row?.public_slug ?? "").trim(),
        is_admin: row?.is_admin === true,
        account_type: String(row?.account_type ?? "").trim(),
    };
}

export function unrelatedProfileFieldsUnchanged(before, after, allowedChanges = {}) {
    const base = normalizeProfileInvariantFields(before);
    const next = normalizeProfileInvariantFields(after);
    for (const key of Object.keys(base)) {
        if (key === "is_admin" || key === "account_type") continue;
        if (allowedChanges[key] !== undefined) {
            if (String(next[key]) !== String(allowedChanges[key])) return false;
            continue;
        }
        if (base[key] !== next[key]) return false;
    }
    return privilegedFieldsUnchanged(before, after);
}

export function hashSnapshot(value) {
    return createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);
}

export function profileSnapshotDigest(row) {
    return hashSnapshot({
        privileged: pickPrivilegedProfileFields(row),
        invariant: normalizeProfileInvariantFields(row),
        display_name: String(row?.display_name ?? "").trim(),
        updated_at: String(row?.updated_at ?? "").trim(),
    });
}

export function normalizeUserRolesSnapshot(rows) {
    const list = Array.isArray(rows) ? rows : [];
    return list
        .map((row) => ({
            user_id: String(row.user_id || "").trim(),
            role: String(row.role || "").trim().toLowerCase(),
            status: String(row.status || "").trim().toLowerCase(),
        }))
        .filter((row) => row.user_id && row.role)
        .sort((left, right) => `${left.user_id}:${left.role}`.localeCompare(`${right.user_id}:${right.role}`));
}

export function userRolesSnapshotsEqual(beforeRows, afterRows) {
    return JSON.stringify(normalizeUserRolesSnapshot(beforeRows))
        === JSON.stringify(normalizeUserRolesSnapshot(afterRows));
}

const ESCALATION_ERROR_RE = /permission denied|cannot be changed|cannot be set|cannot be granted|row-level security|42501|PGRST/i;

export function isPrivilegeEscalationRejection(errorLike) {
    const parts = [];
    if (errorLike && typeof errorLike === "object") {
        parts.push(String(errorLike.message || ""));
        parts.push(String(errorLike.code || ""));
        parts.push(String(errorLike.details || ""));
        parts.push(String(errorLike.hint || ""));
    }
    else {
        parts.push(String(errorLike || ""));
    }
    return ESCALATION_ERROR_RE.test(parts.join(" "));
}

export function sanitizeSmokeErrorDetail(errorLike) {
    const raw = errorLike && typeof errorLike === "object"
        ? String(errorLike.message || errorLike.code || "error")
        : String(errorLike || "");
    if (JWT_RE.test(raw)) return "[redacted-error]";
    if (raw.length > 160) return `${raw.slice(0, 80)}…[truncated]`;
    return raw;
}

export function disposableProbeEmail(prefix) {
    const safe = String(prefix || "profile-priv-smoke").replace(/[^a-z0-9-]/gi, "-").slice(0, 40);
    return `${safe}-${Date.now()}@probe.local`;
}

export function disposableProbePassword() {
    return `Probe_${Date.now()}_Priv1!`;
}

export function redactSmokePayload(value) {
    if (value === null || value === undefined) return value;
    if (typeof value === "string") {
        if (JWT_RE.test(value)) return "[redacted-jwt]";
        if (value.length > 120) return `${value.slice(0, 40)}…[truncated]`;
        return value;
    }
    if (Array.isArray(value)) return value.map((entry) => redactSmokePayload(entry));
    if (typeof value === "object") {
        const out = {};
        for (const [key, entry] of Object.entries(value)) {
            if (/token|password|secret|key|authorization|cookie/i.test(key)) {
                out[key] = "[redacted]";
            }
            else if (key === "display_name" || key === "email" || key === "biography") {
                out[key] = "[redacted-pii]";
            }
            else {
                out[key] = redactSmokePayload(entry);
            }
        }
        return out;
    }
    return value;
}

export function shortUserId(userId) {
    const id = String(userId || "").trim();
    if (id.length < 12) return "[invalid-id]";
    return `${id.slice(0, 8)}…`;
}

export const CLEANUP_RECOVERY_INSTRUCTIONS = [
    "1. Open Supabase Auth for project jzlegcbotqfzevtczwhx (staging only).",
    "2. Search for the disposable email suffix @probe.local from this run timestamp.",
    "3. Delete the auth user via Test Account Cleanup (owner) or admin deleteUser.",
    "4. Confirm profiles and user_roles rows for that user_id are removed.",
    "Note: SIGKILL, power loss, or forced termination can prevent finally cleanup from running.",
].join(" ");

export function createCleanupTracker() {
    return {
        disposableUserId: "",
        cleanupAttempted: false,
        cleanupSucceeded: false,
        cleanupError: "",
    };
}

/**
 * @typedef {{ skipped: true, reason: string }
 *   | { skipped: false, ok: true }
 *   | { skipped: false, ok: false, error: string }} DisposableCleanupResult
 */

/**
 * @param {ReturnType<typeof createCleanupTracker>} tracker
 * @param {(userId: string) => Promise<void>} cleanupFn
 * @returns {Promise<DisposableCleanupResult>}
 */
export async function runDisposableCleanupOnce(tracker, cleanupFn) {
    if (!tracker.disposableUserId || tracker.cleanupSucceeded) {
        return { skipped: true, reason: tracker.cleanupSucceeded ? "already-cleaned" : "no-user" };
    }
    if (tracker.cleanupAttempted) {
        return { skipped: true, reason: "duplicate-prevented" };
    }
    tracker.cleanupAttempted = true;
    try {
        await cleanupFn(tracker.disposableUserId);
        tracker.cleanupSucceeded = true;
        tracker.cleanupError = "";
        return { skipped: false, ok: true };
    }
    catch (error) {
        tracker.cleanupError = sanitizeSmokeErrorDetail(error);
        return { skipped: false, ok: false, error: tracker.cleanupError };
    }
}

/**
 * Canonical interpretation of {@link runDisposableCleanupOnce} return value (fail-closed on malformed).
 * @param {unknown} cleanup
 * @returns {{ kind: "success" | "failed" | "skipped" | "invalid", reason?: string, error?: string }}
 */
export function classifyDisposableCleanupResult(cleanup) {
    if (!cleanup || typeof cleanup !== "object") {
        return { kind: "invalid", error: "malformed_cleanup_result" };
    }
    const row = /** @type {Record<string, unknown>} */ (cleanup);
    if (row.skipped === true) {
        const reason = typeof row.reason === "string" ? row.reason : "";
        return { kind: "skipped", reason };
    }
    if (row.skipped === false && row.ok === true) {
        return { kind: "success" };
    }
    if (row.skipped === false && row.ok === false) {
        const error = typeof row.error === "string" && row.error ? row.error : "cleanup_failed";
        return { kind: "failed", error };
    }
    return { kind: "invalid", error: "malformed_cleanup_result" };
}

/**
 * Smoke-runner view of a disposable cleanup result (single contract for pass/fail/skip + run exit).
 * @param {unknown} cleanup
 */
export function disposableCleanupRunnerOutcome(cleanup) {
    const classified = classifyDisposableCleanupResult(cleanup);
    switch (classified.kind) {
        case "success":
            return {
                recordPass: true,
                recordSkip: false,
                runFailed: false,
                detail: "",
                emitRecovery: false,
            };
        case "failed":
            return {
                recordPass: false,
                recordSkip: false,
                runFailed: true,
                detail: classified.error || "cleanup_failed",
                emitRecovery: true,
            };
        case "invalid":
            return {
                recordPass: false,
                recordSkip: false,
                runFailed: true,
                detail: classified.error || "malformed_cleanup_result",
                emitRecovery: true,
            };
        case "skipped":
            if (classified.reason === "duplicate-prevented") {
                return {
                    recordPass: false,
                    recordSkip: true,
                    runFailed: false,
                    detail: "already attempted",
                    emitRecovery: false,
                };
            }
            if (classified.reason === "already-cleaned" || classified.reason === "no-user") {
                return {
                    recordPass: false,
                    recordSkip: true,
                    runFailed: false,
                    detail: classified.reason,
                    emitRecovery: false,
                };
            }
            return {
                recordPass: false,
                recordSkip: false,
                runFailed: true,
                detail: classified.reason || "unknown_skip_reason",
                emitRecovery: true,
            };
        default:
            return {
                recordPass: false,
                recordSkip: false,
                runFailed: true,
                detail: "malformed_cleanup_result",
                emitRecovery: true,
            };
    }
}