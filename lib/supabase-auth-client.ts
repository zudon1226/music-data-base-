/**
 * DESKTOP ONLY — single browser Supabase auth client.
 *
 * Auth requests go directly to the locked Supabase project host.
 * No custom fetch wrappers. No duplicate GoTrue clients.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
    extractSupabaseProjectRefFromKey,
    readSupabaseAnonKey,
    resolveBrowserSupabaseProjectSelection,
} from "./supabase-config";
import { createSupabaseAuthStorage } from "./supabase-auth-storage";

const DESKTOP_BROWSER_CLIENT_KEY = "__mdb_desktop_supabase_client__";
const DESKTOP_BROWSER_CLIENT_META_KEY = "__mdb_desktop_supabase_client_meta__";

type DesktopBrowserClientGlobal = typeof globalThis & {
    [DESKTOP_BROWSER_CLIENT_KEY]?: SupabaseClient;
    [DESKTOP_BROWSER_CLIENT_META_KEY]?: {
        projectRef: string;
        authHost: string;
        anonRef: string;
    };
};

/** Redacted browser auth surface for staging/prod parity checks (no keys). */
export function describeBrowserSupabaseAuthSurface() {
    const selection = resolveBrowserSupabaseProjectSelection();
    const supabaseUrl = selection.projectUrl;
    const anonKey = readBrowserValidatedAnonKey(selection);
    const anonRef = extractSupabaseProjectRefFromKey(anonKey) || "";
    let authHost = "";
    try {
        authHost = new URL(supabaseUrl).hostname;
    }
    catch {
        authHost = "";
    }
    return {
        browserMode: selection.mode,
        projectRef: selection.projectRef,
        authHost,
        anonProjectRef: anonRef,
        anonMatchesProject: anonRef === selection.projectRef,
        browserIdentity: (process.env.NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY || "production").trim(),
    };
}

function readBrowserValidatedAnonKey(selection = resolveBrowserSupabaseProjectSelection()) {
    const anonKey = readSupabaseAnonKey();
    const anonRef = extractSupabaseProjectRefFromKey(anonKey) || "";
    if (anonRef && anonRef !== selection.projectRef) {
        throw new Error(
            `NEXT_PUBLIC_SUPABASE_ANON_KEY targets project "${anonRef}" but the browser Supabase client is locked to "${selection.projectRef}". `
            + "Restart with node scripts/run-staging-dev.mjs and hard-refresh the browser.",
        );
    }
    return anonKey;
}

function assertDirectSupabaseAuthUrl(supabaseUrl: string) {
    let parsed: URL;
    try {
        parsed = new URL(supabaseUrl);
    }
    catch {
        throw new Error(`Invalid Supabase auth URL: ${supabaseUrl}`);
    }
    if (parsed.protocol !== "https:") {
        throw new Error(`Supabase auth URL must be https. Current value: ${supabaseUrl}`);
    }
    if (!parsed.hostname.toLowerCase().endsWith(".supabase.co")) {
        throw new Error(
            `Supabase auth URL must target *.supabase.co directly, not the app host. Current value: ${supabaseUrl}`,
        );
    }
    if (parsed.pathname !== "/" && parsed.pathname !== "") {
        throw new Error(`Supabase auth URL must be project root, not a path. Current value: ${supabaseUrl}`);
    }
}

function buildDesktopSupabaseClientOptions(anonKey: string, isBrowser: boolean) {
    return {
        auth: {
            storage: isBrowser ? createSupabaseAuthStorage() : undefined,
            persistSession: isBrowser,
            autoRefreshToken: false,
            detectSessionInUrl: isBrowser,
        },
        global: {
            headers: {
                apikey: anonKey,
            },
        },
    } as const;
}

/**
 * Browser GoTrue client — exactly one instance on globalThis.
 * Uses the locked project URL so /auth/v1/* never hits Vercel.
 */
/** Drop cached browser client after native storage mode changes (biometric boot). */
export function invalidateDesktopSupabaseAuthClient() {
    if (typeof window === "undefined") {
        return;
    }
    const scope = globalThis as DesktopBrowserClientGlobal;
    scope[DESKTOP_BROWSER_CLIENT_KEY] = undefined;
    scope[DESKTOP_BROWSER_CLIENT_META_KEY] = undefined;
}

export function createDesktopSupabaseAuthClient(): SupabaseClient {
    const selection = resolveBrowserSupabaseProjectSelection();
    const supabaseUrl = selection.projectUrl;
    assertDirectSupabaseAuthUrl(supabaseUrl);
    const anonKey = readBrowserValidatedAnonKey(selection);
    const anonRef = extractSupabaseProjectRefFromKey(anonKey) || selection.projectRef;
    const authHost = new URL(supabaseUrl).hostname;

    if (typeof window !== "undefined") {
        const scope = globalThis as DesktopBrowserClientGlobal;
        const cached = scope[DESKTOP_BROWSER_CLIENT_KEY];
        const meta = scope[DESKTOP_BROWSER_CLIENT_META_KEY];
        if (
            cached
            && meta
            && meta.projectRef === selection.projectRef
            && meta.authHost === authHost
            && meta.anonRef === anonRef
        ) {
            return cached;
        }
        scope[DESKTOP_BROWSER_CLIENT_KEY] = undefined;
        scope[DESKTOP_BROWSER_CLIENT_META_KEY] = undefined;
        const client = createClient(
            supabaseUrl,
            anonKey,
            buildDesktopSupabaseClientOptions(anonKey, true),
        );
        scope[DESKTOP_BROWSER_CLIENT_KEY] = client;
        scope[DESKTOP_BROWSER_CLIENT_META_KEY] = {
            projectRef: selection.projectRef,
            authHost,
            anonRef,
        };
        return client;
    }

    return createClient(
        supabaseUrl,
        anonKey,
        buildDesktopSupabaseClientOptions(anonKey, false),
    );
}

/** SSR stub — no persisted browser session, never stored on globalThis. */
export function createDesktopSupabaseServerStubClient(): SupabaseClient {
    const selection = resolveBrowserSupabaseProjectSelection();
    const supabaseUrl = selection.projectUrl;
    assertDirectSupabaseAuthUrl(supabaseUrl);
    const anonKey = readBrowserValidatedAnonKey(selection);
    return createClient(
        supabaseUrl,
        anonKey,
        buildDesktopSupabaseClientOptions(anonKey, false),
    );
}

export function readDesktopSupabaseAuthConfig() {
    const selection = resolveBrowserSupabaseProjectSelection();
    const supabaseUrl = selection.projectUrl;
    assertDirectSupabaseAuthUrl(supabaseUrl);
    return {
        supabaseUrl,
        projectUrl: supabaseUrl,
        anonKey: readBrowserValidatedAnonKey(selection),
    };
}