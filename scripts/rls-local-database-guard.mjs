/**
 * Fail-closed guards for apply-approved-creator-upload-rls.mjs (local Postgres only).
 * No credentials are logged.
 */

export const LOCAL_RLS_CONFIRM_ENV = "MDB_LOCAL_RLS_APPLY_CONFIRM";
export const LOCAL_RLS_CONFIRM_VALUE = "local-only";

const ALLOWED_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

/** Locked production + preview staging refs — never targets for this script. */
const FORBIDDEN_PROJECT_REFS = new Set([
    "aehuszoadgqtbkxsliyy",
    "jzlegcbotqfzevtczwhx",
]);

export function normalizeDatabaseUrlInput(raw) {
    return String(raw || "").trim();
}

function tryParseUrl(databaseUrl) {
    const normalized = normalizeDatabaseUrlInput(databaseUrl);
    if (!normalized) return { ok: false, reason: "DATABASE_URL is missing or empty." };
    let parsed;
    try {
        parsed = new URL(normalized);
    } catch {
        return { ok: false, reason: "DATABASE_URL is not a valid URL." };
    }
    return { ok: true, parsed, normalized };
}

export function databaseUrlHostname(databaseUrl) {
    const attempt = tryParseUrl(databaseUrl);
    if (!attempt.ok) return "";
    return attempt.parsed.hostname.toLowerCase();
}

export function databaseUrlContainsForbiddenProjectRef(databaseUrl) {
    const lower = normalizeDatabaseUrlInput(databaseUrl).toLowerCase();
    for (const ref of FORBIDDEN_PROJECT_REFS) {
        if (lower.includes(ref)) return ref;
        if (lower.includes(`${ref}.supabase.co`)) return ref;
        if (lower.includes(`db.${ref}.supabase.co`)) return ref;
    }
    return "";
}

export function isExplicitLocalDatabaseHost(hostname) {
    const host = String(hostname || "").trim().toLowerCase();
    return ALLOWED_HOSTS.has(host);
}

export function readLocalRlsConfirmation(env = process.env) {
    return String(env[LOCAL_RLS_CONFIRM_ENV] || "").trim().toLowerCase();
}

/**
 * @returns {{ allowed: true } | { allowed: false, reason: string }}
 */
export function validateLocalRlsDatabaseTarget(databaseUrl, env = process.env) {
    const attempt = tryParseUrl(databaseUrl);
    if (!attempt.ok) {
        return { allowed: false, reason: attempt.reason };
    }

    const host = attempt.parsed.hostname.toLowerCase();
    if (!isExplicitLocalDatabaseHost(host)) {
        return {
            allowed: false,
            reason: `Refusing non-local database host "${host}". Only 127.0.0.1, localhost, and ::1 are allowed.`,
        };
    }

    const forbiddenRef = databaseUrlContainsForbiddenProjectRef(attempt.normalized);
    if (forbiddenRef) {
        return {
            allowed: false,
            reason: `Refusing database URL that references forbidden Supabase project "${forbiddenRef}".`,
        };
    }

    const scheme = attempt.parsed.protocol.replace(":", "").toLowerCase();
    if (scheme !== "postgres" && scheme !== "postgresql") {
        return {
            allowed: false,
            reason: `Refusing ambiguous database URL scheme "${scheme}". Use postgres:// or postgresql://.`,
        };
    }

    if (readLocalRlsConfirmation(env) !== LOCAL_RLS_CONFIRM_VALUE) {
        return {
            allowed: false,
            reason: `Set ${LOCAL_RLS_CONFIRM_ENV}=${LOCAL_RLS_CONFIRM_VALUE} to confirm local-only migration apply.`,
        };
    }

    return { allowed: true };
}