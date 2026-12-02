/**
 * Preserve password-recovery intent through Vercel Preview Deployment Protection.
 *
 * Vercel edge SSO often intercepts *before* Next.js HTML is served, so the layout boot
 * script may not run on the first hit. Query params (`mdb_pwrecover=1`, PKCE `code=`)
 * survive the SSO return; URL hash tokens usually do not — capture hash in sessionStorage
 * only when the document actually loads (second email tap or unprotected loads).
 */

export const MDB_PW_RECOVER_QUERY = "mdb_pwrecover";
export const MDB_PW_RECOVER_QUERY_VALUE = "1";
/** sessionStorage — hash fragment only, never logged. */
export const MDB_RECOVERY_HASH_STORAGE_KEY = "mdb_auth_recovery_hash_v1";
export const MDB_RECOVERY_PENDING_FLAG_KEY = "mdb_auth_recovery_pending_v1";

const RECOVERY_HASH_TTL_MS = 30 * 60 * 1000;

type StoredRecoveryHash = {
    hash: string;
    savedAt: number;
};

function hasWindow() {
    return typeof window !== "undefined";
}

function readHashParams(hash: string) {
    const normalized = hash.replace(/^#/, "");
    if (!normalized) {
        return null;
    }
    return new URLSearchParams(normalized);
}

export function hashFragmentIndicatesPasswordRecovery(hash: string) {
    const params = readHashParams(hash);
    return params?.get("type") === "recovery";
}

export function searchParamsIndicatePasswordRecovery(search: string) {
    const params = new URLSearchParams(search.replace(/^\?/, ""));
    if (params.get(MDB_PW_RECOVER_QUERY) === MDB_PW_RECOVER_QUERY_VALUE) {
        return true;
    }
    if (params.get("type") === "recovery") {
        return true;
    }
  // PKCE recovery return (query survives Vercel SSO better than hash).
    return Boolean(params.get("code") && params.get(MDB_PW_RECOVER_QUERY) === MDB_PW_RECOVER_QUERY_VALUE);
}

export function capturePasswordRecoveryHashFromUrl() {
    if (!hasWindow()) {
        return;
    }
    const { hash } = window.location;
    if (!hash || !hashFragmentIndicatesPasswordRecovery(hash)) {
        return;
    }
    const payload: StoredRecoveryHash = { hash, savedAt: Date.now() };
    try {
        window.sessionStorage.setItem(MDB_RECOVERY_HASH_STORAGE_KEY, JSON.stringify(payload));
        window.sessionStorage.setItem(MDB_RECOVERY_PENDING_FLAG_KEY, MDB_PW_RECOVER_QUERY_VALUE);
    }
    catch {
        // ignore quota / private mode
    }
}

export function markPasswordRecoveryPending() {
    if (!hasWindow()) {
        return;
    }
    try {
        window.sessionStorage.setItem(MDB_RECOVERY_PENDING_FLAG_KEY, MDB_PW_RECOVER_QUERY_VALUE);
    }
    catch {
        // ignore
    }
}

export function readPasswordRecoveryPendingFlag() {
    if (!hasWindow()) {
        return false;
    }
    try {
        return window.sessionStorage.getItem(MDB_RECOVERY_PENDING_FLAG_KEY) === MDB_PW_RECOVER_QUERY_VALUE;
    }
    catch {
        return false;
    }
}

export function clearPasswordRecoveryPending() {
    if (!hasWindow()) {
        return;
    }
    try {
        window.sessionStorage.removeItem(MDB_RECOVERY_HASH_STORAGE_KEY);
        window.sessionStorage.removeItem(MDB_RECOVERY_PENDING_FLAG_KEY);
    }
    catch {
        // ignore
    }
}

export function restorePasswordRecoveryHashFromStorage() {
    if (!hasWindow()) {
        return false;
    }
    if (window.location.hash && hashFragmentIndicatesPasswordRecovery(window.location.hash)) {
        return false;
    }
    let raw = "";
    try {
        raw = window.sessionStorage.getItem(MDB_RECOVERY_HASH_STORAGE_KEY) || "";
    }
    catch {
        return false;
    }
    if (!raw) {
        return false;
    }
    let payload: StoredRecoveryHash;
    try {
        payload = JSON.parse(raw) as StoredRecoveryHash;
    }
    catch {
        clearPasswordRecoveryPending();
        return false;
    }
    if (!payload.hash || !hashFragmentIndicatesPasswordRecovery(payload.hash)) {
        clearPasswordRecoveryPending();
        return false;
    }
    if (Date.now() - payload.savedAt > RECOVERY_HASH_TTL_MS) {
        clearPasswordRecoveryPending();
        return false;
    }
    const nextUrl = `${window.location.pathname}${window.location.search}${payload.hash}`;
    window.history.replaceState(window.history.state, "", nextUrl);
    try {
        window.sessionStorage.removeItem(MDB_RECOVERY_HASH_STORAGE_KEY);
    }
    catch {
        // ignore
    }
    markPasswordRecoveryPending();
    return true;
}

export function isPasswordRecoveryEntryUrl() {
    if (!hasWindow()) {
        return false;
    }
    if (readPasswordRecoveryPendingFlag()) {
        return true;
    }
    if (searchParamsIndicatePasswordRecovery(window.location.search)) {
        return true;
    }
    if (window.location.hash && hashFragmentIndicatesPasswordRecovery(window.location.hash)) {
        return true;
    }
    return false;
}

/** Append Preview-safe query so Vercel SSO return still opens the reset form. */
export function withPasswordRecoveryEntryQuery(redirectUrl: string) {
    const trimmed = redirectUrl.trim().replace(/\/+$/, "");
    try {
        const url = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`);
        url.searchParams.set(MDB_PW_RECOVER_QUERY, MDB_PW_RECOVER_QUERY_VALUE);
        return url.toString();
    }
    catch {
        const joiner = trimmed.includes("?") ? "&" : "?";
        return `${trimmed}${joiner}${MDB_PW_RECOVER_QUERY}=${MDB_PW_RECOVER_QUERY_VALUE}`;
    }
}

export function stripPasswordRecoveryEntryQueryFromBrowserUrl() {
    if (!hasWindow()) {
        return;
    }
    const params = new URLSearchParams(window.location.search);
    if (!params.has(MDB_PW_RECOVER_QUERY)) {
        return;
    }
    params.delete(MDB_PW_RECOVER_QUERY);
    const search = params.toString();
    const next = `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`;
    window.history.replaceState(window.history.state, "", next);
}

/** Inline boot script (no token logging). */
export const PASSWORD_RECOVERY_BOOT_CAPTURE_SCRIPT = `(function(){try{var h=location.hash;if(h&&h.indexOf("type=recovery")!==-1){sessionStorage.setItem(${JSON.stringify(MDB_RECOVERY_HASH_STORAGE_KEY)},JSON.stringify({hash:h,savedAt:Date.now()}));sessionStorage.setItem(${JSON.stringify(MDB_RECOVERY_PENDING_FLAG_KEY)},${JSON.stringify(MDB_PW_RECOVER_QUERY_VALUE)});}var q=location.search;if(q&&q.indexOf(${JSON.stringify(MDB_PW_RECOVER_QUERY)}=${JSON.stringify(MDB_PW_RECOVER_QUERY_VALUE)})!==-1){sessionStorage.setItem(${JSON.stringify(MDB_RECOVERY_PENDING_FLAG_KEY)},${JSON.stringify(MDB_PW_RECOVER_QUERY_VALUE)});}}catch(e){}})();`;