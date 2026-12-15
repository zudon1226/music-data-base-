/**
 * User-facing copy when Preview/staging Supabase is active (no secrets).
 */
import {
    PREVIEW_STAGING_SUPABASE_PROJECT_REF,
    resolveBrowserSupabaseProjectSelection,
} from "./supabase-config";

export function isPreviewStagingBrowserAuth() {
    try {
        return resolveBrowserSupabaseProjectSelection().mode === "preview-staging";
    }
    catch {
        return false;
    }
}

export function previewStagingLoginHintForAuthError(message: string) {
    const normalized = String(message || "").toLowerCase();
    if (!normalized.includes("invalid login credentials")) {
        return null;
    }
    if (!isPreviewStagingBrowserAuth()) {
        return null;
    }
    return (
        "This Preview deployment uses the staging Supabase project "
        + `(${PREVIEW_STAGING_SUPABASE_PROJECT_REF}). Production sign-in at digitalmusicdatabase.com `
        + "uses a separate database. Sign in here only with a staging test account, or use the production site for your live account."
    );
}

export function previewStagingForgotPasswordSubtitle(fallback: string) {
    if (!isPreviewStagingBrowserAuth()) {
        return fallback;
    }
    return (
        "This Preview uses staging Supabase. Recovery email is sent only if the address exists in staging — "
        + "not for production-only accounts. Use digitalmusicdatabase.com to reset a production password."
    );
}

export function previewStagingPasswordRecoveryAfterProtectionHint() {
    if (!isPreviewStagingBrowserAuth()) {
        return null;
    }
    return (
        "After Vercel Preview login, open the reset link from your email again if you see a session error. "
        + "Use the same browser you used for Forgot password."
    );
}

export function previewStagingPasswordRecoveryConfigError(message: string) {
    const normalized = String(message || "").toLowerCase();
    if (!normalized.includes("redirect") || !isPreviewStagingBrowserAuth()) {
        return null;
    }
    return (
        "Password recovery could not use this Preview URL. Ask the operator to add this deployment URL "
        + "to Supabase Auth redirect URLs on the staging project, then try again."
    );
}