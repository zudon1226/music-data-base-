/** Client helpers for Supabase password recovery (no service role). */

import type { SupabaseClient } from "@supabase/supabase-js";
import {
    isPasswordRecoveryEntryUrl,
    withPasswordRecoveryEntryQuery,
} from "./auth-password-recovery-pending";

/** Hostnames that may use the live browser origin as the recovery redirect. */
export const MDB_CANONICAL_SITE_HOSTS = new Set([
    "digitalmusicdatabase.com",
    "www.digitalmusicdatabase.com",
]);

/**
 * Redirect URLs documented for Supabase Auth (Phase 6 / production DNS).
 * Used by tests — Dashboard must include these before recover will accept redirectTo.
 */
export const SUPABASE_PASSWORD_RECOVERY_REDIRECT_ALLOWLIST = [
    "https://digitalmusicdatabase.com",
    "https://www.digitalmusicdatabase.com",
    "http://localhost:3000",
    "http://localhost:3010",
] as const;

/** Host suffixes that should use the live browser origin for recover redirectTo. */
export const MDB_VERCEL_PREVIEW_HOST_SUFFIX = ".vercel.app";

export function isVercelPreviewDeploymentOrigin(origin: string) {
    try {
        const host = new URL(origin).hostname.toLowerCase();
        return host.endsWith(MDB_VERCEL_PREVIEW_HOST_SUFFIX) || host.endsWith(".vercel.dev");
    }
    catch {
        return false;
    }
}

/** Staging-parity dev ports that must recover back to the same local origin. */
export function isStagingLocalPasswordRecoveryOrigin(origin: string) {
    try {
        const url = new URL(origin);
        const host = url.hostname.toLowerCase();
        if (host !== "localhost" && host !== "127.0.0.1") {
            return false;
        }
        const port = url.port || (url.protocol === "https:" ? "443" : "80");
        return port === "3000" || port === "3010";
    }
    catch {
        return false;
    }
}

export type PasswordRecoveryRedirectContext = {
    /** Synthetic browser origin for unit tests (e.g. https://www.digitalmusicdatabase.com). */
    browserOrigin?: string;
    /** Override NEXT_PUBLIC_SITE_URL in tests. */
    configuredSiteUrl?: string;
};

export function isAllowedPasswordRecoveryRedirect(url: string) {
    const normalized = url.trim().replace(/\/+$/, "");
    return (SUPABASE_PASSWORD_RECOVERY_REDIRECT_ALLOWLIST as readonly string[]).includes(normalized);
}

export function isSupabasePasswordRecoveryUrl() {
    return isPasswordRecoveryEntryUrl();
}

/** redirectTo sent to GoTrue — includes Preview entry query when appropriate. */
export function resolvePasswordRecoveryEmailRedirectUrl(context?: PasswordRecoveryRedirectContext) {
    const origin = resolvePasswordRecoveryRedirectUrl(context);
    if (isVercelPreviewDeploymentOrigin(origin)) {
        return withPasswordRecoveryEntryQuery(origin);
    }
    return origin;
}

export function clearSupabaseAuthFragmentFromUrl() {
    if (typeof window === "undefined") {
        return;
    }
    const nextUrl = `${window.location.pathname}${window.location.search}`;
    window.history.replaceState(window.history.state, "", nextUrl);
}

function readConfiguredSiteUrl(context?: PasswordRecoveryRedirectContext) {
    const raw = context?.configuredSiteUrl ?? process.env.NEXT_PUBLIC_SITE_URL ?? "";
    return raw.trim().replace(/\/+$/, "");
}

function readBrowserOrigin(context?: PasswordRecoveryRedirectContext) {
    if (context?.browserOrigin) {
        return context.browserOrigin.trim().replace(/\/+$/, "");
    }
    if (typeof window !== "undefined") {
        return window.location.origin.replace(/\/+$/, "");
    }
    return "";
}

/**
 * redirectTo for resetPasswordForEmail — must match a Supabase Auth redirect allowlist entry.
 * On Production www/apex hosts, prefer the live browser origin so recover uses the same host
 * the user is on (NEXT_PUBLIC_SITE_URL remains apex for SEO/server routes).
 * On Vercel Preview hostnames, prefer the deployment origin so recovery tokens match the
 * staging-linked browser client (Dashboard must allow the Preview URL).
 *
 * Staging Dashboard (project `jzlegcbotqfzevtczwhx`): Site URL must not stay `http://localhost:3000`
 * for Preview testing, and the Reset Password template must link `{{ .ConfirmationURL }}` (not
 * `{{ .SiteURL }}` alone) or the message will open localhost even when redirectTo is correct.
 */
export function resolvePasswordRecoveryRedirectUrl(context?: PasswordRecoveryRedirectContext) {
    const browserOrigin = readBrowserOrigin(context);
    if (browserOrigin) {
        if (isVercelPreviewDeploymentOrigin(browserOrigin)) {
            return browserOrigin;
        }
        try {
            const host = new URL(browserOrigin).hostname.toLowerCase();
            if (MDB_CANONICAL_SITE_HOSTS.has(host)) {
                return browserOrigin;
            }
        }
        catch {
            // fall through
        }
        if (isStagingLocalPasswordRecoveryOrigin(browserOrigin)) {
            return browserOrigin;
        }
    }

    const configured = readConfiguredSiteUrl(context);
    if (configured) {
        const configuredIsLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(configured);
        const browserIsStagingLocal = Boolean(
            browserOrigin && isStagingLocalPasswordRecoveryOrigin(browserOrigin),
        );
        if (!configuredIsLocalhost || browserIsStagingLocal) {
            return configured;
        }
    }

    if (browserOrigin) {
        return browserOrigin;
    }

    return "http://localhost:3000";
}

/** signUp `emailRedirectTo` — same host rules as password recovery. */
export const resolveAuthEmailRedirectUrl = resolvePasswordRecoveryRedirectUrl;

export async function submitPasswordRecoveryRequest(
    supabase: Pick<SupabaseClient, "auth">,
    email: string,
    context?: PasswordRecoveryRedirectContext,
) {
    const redirectTo = resolvePasswordRecoveryEmailRedirectUrl(context);
    return supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
}