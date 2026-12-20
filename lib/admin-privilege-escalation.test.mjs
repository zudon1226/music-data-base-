/**
 * Privilege-escalation regression tests (mocked — no Supabase / network).
 * Run: node lib/admin-privilege-escalation.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTsJiti } from "./test-ts-jiti.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(path.join(root, rel), "utf8");
const jiti = createTsJiti();

const { isConfirmedPlatformOwnerUser, isPlatformOwnerEmail, PLATFORM_OWNER_EMAIL } = jiti("./server-supabase.ts");
const { authorizeSaveAccountRoleChange } = jiti("./producers-save-account-role-authorize.ts");
const { parseProfileEditableFields } = jiti("./dashboard/profile-fields.ts");
const { buildSignupUserMetadata } = jiti("./auth-user-metadata.ts");
const { SIGNUP_ACCOUNT_TYPES, normalizeSignupAccountType } = jiti("./signup-account-type.ts");

const USER_ID = "11111111-1111-4111-8111-111111111111";
const CONFIRMED = "2026-01-01T00:00:00.000Z";

// --- Owner identity: owner address alone is not enough ---
assert.equal(isConfirmedPlatformOwnerUser({ email: PLATFORM_OWNER_EMAIL, email_confirmed_at: CONFIRMED }), true);
assert.equal(isConfirmedPlatformOwnerUser({ email: ` ${PLATFORM_OWNER_EMAIL.toUpperCase()} `, confirmed_at: CONFIRMED }), true);
assert.equal(isConfirmedPlatformOwnerUser({ email: PLATFORM_OWNER_EMAIL, email_confirmed_at: null }), false);
assert.equal(isConfirmedPlatformOwnerUser({ email: PLATFORM_OWNER_EMAIL }), false);
assert.equal(isConfirmedPlatformOwnerUser({ email: "someone@example.com", email_confirmed_at: CONFIRMED }), false);
assert.equal(isConfirmedPlatformOwnerUser({ email: `${PLATFORM_OWNER_EMAIL}.evil.test`, email_confirmed_at: CONFIRMED }), false);
assert.equal(isConfirmedPlatformOwnerUser(null), false);
assert.equal(isPlatformOwnerEmail(PLATFORM_OWNER_EMAIL), true);

const serverSupabase = read("lib/server-supabase.ts");
assert.match(
    serverSupabase,
    /isPlatformOwnerUserId[\s\S]*?return isConfirmedPlatformOwnerUser\(data\.user\);/,
    "every owner/admin gate resolves the owner through the confirmed-email check",
);

// --- save-account-role: self-promotion to admin is denied without writes ---
function mockSupabase(user) {
    const writes = [];
    const chain = {
        select: () => chain,
        eq: () => chain,
        or: () => chain,
        maybeSingle: async () => ({ data: null, error: null }),
        upsert: (row) => { writes.push(row); return chain; },
        update: (row) => { writes.push(row); return chain; },
        insert: (row) => { writes.push(row); return chain; },
    };
    return {
        writes,
        auth: { admin: { getUserById: async () => ({ data: { user }, error: null }) } },
        from: () => chain,
    };
}

const resolvedEmails = [];
const listenerCapabilities = async (_userId, email) => {
    resolvedEmails.push(email);
    return { primaryRole: "listener", isAdmin: false };
};

{
    resolvedEmails.length = 0;
    await authorizeSaveAccountRoleChange(mockSupabase({ email: PLATFORM_OWNER_EMAIL, email_confirmed_at: null }), USER_ID, "admin", listenerCapabilities);
    assert.deepEqual(resolvedEmails, [""], "unconfirmed owner address never reaches the capability resolver as the owner");
}

for (const user of [
    { email: "listener@example.com", email_confirmed_at: CONFIRMED },
    { email: PLATFORM_OWNER_EMAIL, email_confirmed_at: null },
]) {
    for (const requested of ["admin", "ADMIN", " admin ", "producer", "artist"]) {
        const supabase = mockSupabase(user);
        const result = await authorizeSaveAccountRoleChange(supabase, USER_ID, requested, listenerCapabilities);
        assert.equal(result.ok, false, `${user.email}/${user.email_confirmed_at ? "confirmed" : "unconfirmed"} -> ${requested}`);
        assert.equal(result.httpStatus, 403);
        assert.equal(supabase.writes.length, 0, "authorization never writes");
    }
}

{
    const supabase = mockSupabase({ email: PLATFORM_OWNER_EMAIL, email_confirmed_at: CONFIRMED });
    const result = await authorizeSaveAccountRoleChange(supabase, USER_ID, "listener", listenerCapabilities);
    assert.equal(result.ok, true, "confirmed owner keeps legitimate admin access");
    assert.equal(result.accountType, "admin");
    assert.equal(result.isPlatformOwner, true);
}

// --- Profile edits: privilege fields in the request body are ignored ---
{
    const { fields } = parseProfileEditableFields({
        displayName: "Me",
        is_admin: true,
        isAdmin: true,
        account_type: "admin",
        accountType: "admin",
        role: "admin",
        user_roles: [{ role: "admin" }],
    });
    for (const key of ["is_admin", "isAdmin", "account_type", "accountType", "role", "user_roles"]) {
        assert.equal(Object.hasOwn(fields, key), false, `editable profile fields exclude ${key}`);
    }
}

const userProfileRoute = read("app/api/user-profile/route.ts");
assert.doesNotMatch(userProfileRoute, /\.\.\.body\b/, "user-profile route never spreads the request body into writes");
assert.doesNotMatch(userProfileRoute, /is_admin\s*:/, "user-profile route never writes is_admin");

// --- Signup: metadata cannot request admin; admin is not a signup account type ---
{
    const metadata = buildSignupUserMetadata({ displayName: "New", requestedAccountType: "admin" });
    assert.equal(metadata.role, "listener", "signup metadata always starts as listener");
    assert.notEqual(metadata.is_admin, true);
    assert.equal(SIGNUP_ACCOUNT_TYPES.includes("admin"), false);
    assert.equal(normalizeSignupAccountType("admin"), null);
}

// --- Database protection contract (Production enforcement confirmed read-only in 8W.70) ---
{
    const sql = read("supabase/migrations/202610272000_lock_profile_privilege_columns.sql");
    assert.match(sql, /before insert or update on public\.profiles/);
    assert.match(sql, /is_admin cannot be set by client insert/);
    assert.match(sql, /is_admin cannot be changed by client update/);
    assert.match(sql, /account_type cannot be changed by client update/);
    assert.match(sql, /before insert or update on public\.user_roles/);
    assert.match(sql, /admin role cannot be granted by client insert/);
    assert.match(sql, /revoke insert, update, delete on table public\.user_roles from authenticated/);
    const updateGrant = sql.match(/grant update \(([\s\S]*?)\) on table public\.profiles to authenticated/);
    const insertGrant = sql.match(/grant insert \(([\s\S]*?)\) on table public\.profiles to authenticated/);
    assert.ok(updateGrant && insertGrant, "column grants present");
    for (const grant of [updateGrant[1], insertGrant[1]]) {
        assert.doesNotMatch(grant, /\bis_admin\b/);
        assert.doesNotMatch(grant, /\baccount_type\b/);
    }
}

// --- Owner-only admin surfaces resolve the session server-side ---
{
    const cleanupRoute = read("app/api/launch/test-account-cleanup/route.ts");
    assert.match(cleanupRoute, /requirePlatformOwnerUserId|requireAuthenticatedPlatformOwner/);
    const controlCenterRoute = read("app/api/launch/platform-control-center/route.ts");
    assert.match(controlCenterRoute, /requireAuthenticatedPlatformOwner|requirePlatformOwnerUserId/);
}

console.log("admin-privilege-escalation.test.mjs PASS");
