/**
 * Documented DB contract for authenticated clients (matches 202610272000 migration).
 * Used by local tests — not a runtime security gate.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MIGRATION = "202610272000_lock_profile_privilege_columns.sql";

export const PROFILE_PRIVILEGE_MIGRATION_FILE = MIGRATION;

export const AUTHENTICATED_PROFILE_UPDATE_ALLOWED = [
    "display_name",
    "username",
    "avatar_url",
    "banner_url",
    "bio",
    "website",
    "social_links",
    "city",
    "country",
    "public_slug",
    "preferred_language",
    "updated_at",
];

export const PROFILE_PRIVILEGED_COLUMNS = ["is_admin", "account_type"];

/** Authenticated role has no INSERT on user_roles after lock migration. */
export const AUTHENTICATED_USER_ROLES_INSERT_ALLOWED = false;

export function loadProfilePrivilegeMigrationSql(rootDir) {
    const root = rootDir || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    return readFileSync(path.join(root, "supabase/migrations", MIGRATION), "utf8");
}

export function assertMigrationMatchesDocumentedContract(sql) {
    const text = String(sql || "");
    const checks = [
        [/revoke insert, update, delete on table public\.user_roles from authenticated/i, "user_roles revoke authenticated"],
        [/grant select on table public\.user_roles to authenticated/i, "user_roles select grant"],
        [/prevent_client_admin_role_grant/i, "admin role trigger"],
        [/prevent_client_profile_privilege_change/i, "profile privilege trigger"],
        [/grant update \(\s*display_name/i, "profiles column update grant"],
    ];
    const missing = checks.filter(([re]) => !re.test(text)).map(([, label]) => label);
    if (missing.length > 0) {
        throw new Error(`Migration contract mismatch. Missing: ${missing.join(", ")}`);
    }
}