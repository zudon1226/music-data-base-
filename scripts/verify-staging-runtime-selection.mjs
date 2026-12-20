/**
 * Read-only staging runtime identity (refs only). Requires staging env in process.
 * Usage: run with parent .env.staging.local + VERCEL_ENV=preview loaded.
 */
import {
    PREVIEW_STAGING_SUPABASE_PROJECT_REF,
    SUPABASE_PROJECT_REF,
    describeSupabaseRuntimeIdentity,
    readBrowserBuildIdentity,
    readSupabaseProjectUrl,
    readSupabaseServiceRoleKey,
    resolveBrowserSupabaseProjectSelection,
    resolveServerSupabaseProjectSelection,
    resolveSupabaseStorageUploadUrl,
    extractSupabaseProjectRefFromKey,
} from "../lib/supabase-config.ts";

const STAGING = PREVIEW_STAGING_SUPABASE_PROJECT_REF;
const PROD = SUPABASE_PROJECT_REF;

function hostRef(url) {
    try {
        const h = new URL(url).hostname;
        if (h.endsWith(".supabase.co")) return h.replace(/\.supabase\.co$/, "");
        if (h.endsWith(".storage.supabase.co")) return h.replace(/\.storage\.supabase\.co$/, "");
        return h;
    } catch {
        return "";
    }
}

const serverSel = resolveServerSupabaseProjectSelection();
const browserSel = resolveBrowserSupabaseProjectSelection();
const serverUrl = readSupabaseProjectUrl();
const serviceRef = extractSupabaseProjectRefFromKey(readSupabaseServiceRoleKey());
const storageUrl = resolveSupabaseStorageUploadUrl();
const identity = describeSupabaseRuntimeIdentity();

const out = {
    browser_project_ref: browserSel.projectRef,
    browser_mode: browserSel.mode,
    browser_build_identity: readBrowserBuildIdentity(),
    server_project_ref: serverSel.projectRef,
    server_mode: serverSel.mode,
    server_url_ref: hostRef(serverUrl),
    service_role_ref: serviceRef,
    storage_upload_ref: hostRef(storageUrl),
    legal_api_expected_ref: serverSel.projectRef,
    production_ref_seen: [
        browserSel.projectRef,
        serverSel.projectRef,
        hostRef(serverUrl),
        serviceRef,
        hostRef(storageUrl),
    ].includes(PROD),
    all_staging: [
        browserSel.projectRef,
        serverSel.projectRef,
        hostRef(serverUrl),
        serviceRef,
    ].every((r) => r === STAGING),
};

if (!out.all_staging || out.production_ref_seen) {
    console.error("FAIL staging-runtime-selection", JSON.stringify(out));
    process.exit(1);
}
console.log("PASS staging-runtime-selection", JSON.stringify(out));