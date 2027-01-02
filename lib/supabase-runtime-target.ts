/**
 * Development-only isolated Supabase E2E targeting.
 * Default: production locked project (see supabase-config.ts).
 */

import { SUPABASE_PROJECT_REF, SUPABASE_PROJECT_URL } from "./supabase-config-constants";

export const ISOLATED_SUPABASE_SERVER_FLAG = "MDB_ISOLATED_SUPABASE_E2E";
export const ISOLATED_SUPABASE_PUBLIC_FLAG = "NEXT_PUBLIC_MDB_ISOLATED_SUPABASE";
export const ISOLATED_SUPABASE_URL = "http://127.0.0.1:54321";

/** Disposable mixtape Phase 6 Supabase (distinct ports from the ALL-IN-ONE local stack). */
export const MIXTAPE_PHASE6_FLAG = "MIXTAPE_PHASE6";
export const MIXTAPE_PHASE6_PROJECT_ID_ENV = "MIXTAPE_PHASE6_PROJECT_ID";
export const MIXTAPE_PHASE6_DEFAULT_API_PORT = 55421;

export function readMixtapePhase6ApiPort(): number {
    const raw = stripEnvQuotes(process.env.MIXTAPE_PHASE6_API_PORT || "");
    const parsed = raw ? Number.parseInt(raw, 10) : MIXTAPE_PHASE6_DEFAULT_API_PORT;
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 65535) {
        return MIXTAPE_PHASE6_DEFAULT_API_PORT;
    }
    return parsed;
}

export function resolveMixtapePhase6SupabaseUrl(): string {
    return `http://127.0.0.1:${readMixtapePhase6ApiPort()}`;
}

export function readMixtapePhase6ProjectId(): string {
    return stripEnvQuotes(process.env[MIXTAPE_PHASE6_PROJECT_ID_ENV] || "") || "mdb-mixtape-phase6";
}

export function isMixtapePhase6IsolatedEnabled(): boolean {
    if (!parseTruthyFlag(process.env[MIXTAPE_PHASE6_FLAG])) {
        return false;
    }
    if (isProductionRuntime() || isVercelRuntime()) {
        throw new Error(`${MIXTAPE_PHASE6_FLAG} cannot be enabled on production or Vercel.`);
    }
    if (process.env.NODE_ENV !== "development") {
        throw new Error(`${MIXTAPE_PHASE6_FLAG} requires NODE_ENV=development.`);
    }
    return true;
}

export function assertMixtapePhase6SupabaseUrl(url: string, label: string) {
    let parsed: URL;
    try {
        parsed = new URL(stripEnvQuotes(url));
    }
    catch {
        throw new Error(`${label} must be a valid URL.`);
    }
    const expectedPort = String(readMixtapePhase6ApiPort());
    if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1" || parsed.port !== expectedPort) {
        throw new Error(
            `${label} must be ${resolveMixtapePhase6SupabaseUrl()} in mixtape Phase 6 mode (got ${url}).`,
        );
    }
    if (parsed.pathname !== "/" && parsed.pathname !== "") {
        throw new Error(`${label} must not include a path.`);
    }
}

function stripEnvQuotes(value: string) {
    return value.trim().replace(/^["']|["']$/g, "");
}

function decodeJwtPayload(key: string) {
    try {
        const payload = key.split(".")[1];
        if (!payload) return null;
        const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
        const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
        const jsonStr =
            typeof Buffer !== "undefined"
                ? Buffer.from(padded, "base64").toString("utf8")
                : atob(padded);
        return JSON.parse(jsonStr) as { role?: string; ref?: string; iss?: string };
    }
    catch {
        return null;
    }
}

export function extractJwtProjectRef(key: string) {
    const payload = decodeJwtPayload(stripEnvQuotes(key).replace(/\s+/g, ""));
    if (!payload) return "";
    const directRef = String(payload.ref || "").trim();
    if (directRef) return directRef;
    const iss = String(payload.iss || "").trim();
    const hostMatch = iss.match(/https?:\/\/([a-z0-9]+)\.supabase\.co/i);
    if (hostMatch?.[1]) return hostMatch[1];
    if (iss === "supabase") return SUPABASE_PROJECT_REF;
    return "";
}

function parseTruthyFlag(value: string | undefined) {
    const normalized = stripEnvQuotes(value || "").toLowerCase();
    return normalized === "1" || normalized === "true" || normalized === "yes";
}

export function isProductionRuntime() {
    return process.env.NODE_ENV === "production";
}

export function isVercelRuntime() {
    return Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
}

export function readIsolatedServerFlag() {
    return parseTruthyFlag(process.env[ISOLATED_SUPABASE_SERVER_FLAG]);
}

export function readIsolatedPublicFlag() {
    return parseTruthyFlag(process.env[ISOLATED_SUPABASE_PUBLIC_FLAG]);
}

function assertIsolatedFlagsAllowedInCurrentRuntime() {
    if (isProductionRuntime() || isVercelRuntime()) {
        if (readIsolatedServerFlag() || readIsolatedPublicFlag()) {
            throw new Error(
                "Isolated Supabase E2E flags cannot be enabled in production or on Vercel.",
            );
        }
        return;
    }
    if (process.env.NODE_ENV !== "development") {
        if (readIsolatedServerFlag() || readIsolatedPublicFlag()) {
            throw new Error(
                "Isolated Supabase E2E is only allowed when NODE_ENV=development.",
            );
        }
    }
}

function isDevelopmentIsolatedRuntime() {
    assertIsolatedFlagsAllowedInCurrentRuntime();
    return !isProductionRuntime()
        && !isVercelRuntime()
        && process.env.NODE_ENV === "development";
}

/**
 * Server-side isolated mode: both flags must match and be enabled.
 * Validates flag parity (server-only flag is not available in the browser bundle).
 */
export function isIsolatedSupabaseServerE2EEnabled() {
    if (!isDevelopmentIsolatedRuntime()) {
        return false;
    }
    const server = readIsolatedServerFlag();
    const pub = readIsolatedPublicFlag();
    if (server !== pub) {
        throw new Error(
            `${ISOLATED_SUPABASE_SERVER_FLAG} and ${ISOLATED_SUPABASE_PUBLIC_FLAG} must match (both enabled or both disabled).`,
        );
    }
    return server && pub;
}

/**
 * Browser / client bundle isolated mode: public flag only + loopback URL validation.
 * Does not read or require the server-only isolation flag.
 */
export function isIsolatedSupabaseBrowserE2EEnabled() {
    if (!isDevelopmentIsolatedRuntime()) {
        return false;
    }
    if (!readIsolatedPublicFlag()) {
        return false;
    }
    assertIsolatedSupabaseUrl(readConfiguredIsolatedPublicUrl(), "NEXT_PUBLIC_SUPABASE_URL");
    return true;
}

/** @deprecated Prefer isIsolatedSupabaseServerE2EEnabled for server code. */
export function isIsolatedSupabaseE2EEnabled() {
    return isIsolatedSupabaseServerE2EEnabled();
}

function normalizeUrlForCompare(raw: string) {
    const url = stripEnvQuotes(raw).replace(/\/+$/, "");
    try {
        const parsed = new URL(url);
        return `${parsed.protocol}//${parsed.hostname}:${parsed.port || (parsed.protocol === "https:" ? "443" : "80")}${parsed.pathname === "/" ? "" : parsed.pathname}`;
    }
    catch {
        return url;
    }
}

export function assertIsolatedSupabaseUrl(url: string, label: string) {
    let parsed: URL;
    try {
        parsed = new URL(stripEnvQuotes(url));
    }
    catch {
        throw new Error(`${label} must be a valid URL.`);
    }
    if (parsed.protocol !== "http:") {
        throw new Error(`${label} must use http in isolated mode (got ${parsed.protocol}).`);
    }
    if (parsed.hostname !== "127.0.0.1") {
        throw new Error(`${label} must be http://127.0.0.1:54321 (got host ${parsed.hostname}).`);
    }
    if (parsed.port !== "54321") {
        throw new Error(`${label} must use port 54321 (got ${parsed.port || "default"}).`);
    }
    if (parsed.pathname !== "/" && parsed.pathname !== "") {
        throw new Error(`${label} must not include a path.`);
    }
    if (parsed.username || parsed.password) {
        throw new Error(`${label} must not include credentials.`);
    }
}

export function readConfiguredIsolatedPublicUrl() {
    return stripEnvQuotes(process.env.NEXT_PUBLIC_SUPABASE_URL || "");
}

export function readConfiguredIsolatedServerUrl() {
    return stripEnvQuotes(process.env.MDB_SUPABASE_URL || "");
}

export function assertIsolatedSupabaseConfigParity() {
    const publicUrl = readConfiguredIsolatedPublicUrl();
    const serverUrl = readConfiguredIsolatedServerUrl();
    assertIsolatedSupabaseUrl(publicUrl, "NEXT_PUBLIC_SUPABASE_URL");
    assertIsolatedSupabaseUrl(serverUrl, "MDB_SUPABASE_URL");
    if (normalizeUrlForCompare(publicUrl) !== normalizeUrlForCompare(ISOLATED_SUPABASE_URL)
        || normalizeUrlForCompare(serverUrl) !== normalizeUrlForCompare(ISOLATED_SUPABASE_URL)) {
        throw new Error("Isolated Supabase URLs must exactly target http://127.0.0.1:54321.");
    }
    if (normalizeUrlForCompare(publicUrl) !== normalizeUrlForCompare(serverUrl)) {
        throw new Error("MDB_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_URL must match in isolated mode.");
    }
}

export function assertIsolatedSupabaseKeyNotProduction(key: string, label: string) {
    const clean = stripEnvQuotes(key).replace(/\s+/g, "");
    if (!clean) {
        throw new Error(`${label} is missing.`);
    }
    if (clean.startsWith("sb_secret_") || clean.startsWith("sb_publishable_")) {
        return;
    }
    if (isMixtapePhase6IsolatedEnabled()) {
        return;
    }
    const ref = extractJwtProjectRef(clean);
    if (ref && ref === SUPABASE_PROJECT_REF) {
        throw new Error(
            `${label} appears to be for production project "${SUPABASE_PROJECT_REF}" and cannot be used in isolated E2E mode.`,
        );
    }
}

/**
 * Dev loopback when the public isolated flag + 127.0.0.1 URL are set (e.g. edge proxy may not see server-only E2E flag).
 */
export function isIsolatedSupabaseLoopbackDevelopmentEnabled() {
    if (!isDevelopmentIsolatedRuntime()) {
        return false;
    }
    if (!readIsolatedPublicFlag()) {
        return false;
    }
    try {
        assertIsolatedSupabaseUrl(readConfiguredIsolatedPublicUrl(), "NEXT_PUBLIC_SUPABASE_URL");
        return true;
    }
    catch {
        return false;
    }
}

export function resolveSupabaseApiUrl(): string {
    if (isMixtapePhase6IsolatedEnabled()) {
        assertMixtapePhase6SupabaseUrl(readConfiguredIsolatedPublicUrl(), "NEXT_PUBLIC_SUPABASE_URL");
        return resolveMixtapePhase6SupabaseUrl();
    }
    if (isIsolatedSupabaseServerE2EEnabled()) {
        assertIsolatedSupabaseConfigParity();
        return ISOLATED_SUPABASE_URL;
    }
    if (isIsolatedSupabaseLoopbackDevelopmentEnabled()) {
        return ISOLATED_SUPABASE_URL;
    }
    return SUPABASE_PROJECT_URL;
}

export { SUPABASE_PROJECT_REF, SUPABASE_PROJECT_URL };
