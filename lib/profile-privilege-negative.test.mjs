/**
 * Negative privilege regression tests (mocked — no Supabase / network).
 * Run: node lib/profile-privilege-negative.test.mjs
 */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTsJiti } from "./test-ts-jiti.mjs";
import {
    assertMigrationMatchesDocumentedContract,
    AUTHENTICATED_USER_ROLES_INSERT_ALLOWED,
    loadProfilePrivilegeMigrationSql,
    PROFILE_PRIVILEGED_COLUMNS,
} from "./profile-privilege-db-contract.mjs";
import { isPrivilegeEscalationRejection } from "./staging-profile-privilege-smoke-core.mjs";

const jiti = createTsJiti();
const {
    canSelfServiceChangeAccountType,
    LISTENER_SELF_PROMOTE_BLOCKED_MESSAGE,
} = jiti("./resolved-account-role.ts");
const {
    authorizeSaveAccountRoleChange,
    FOUNDING_MEMBER_SAVE_ACCOUNT_ROLE_DENIED_MESSAGE,
} = jiti("./producers-save-account-role-authorize.ts");
const { ensureProfileRow } = jiti("./sync-auth-user-metadata.ts");
const { applySignupAccountTypeGrants, resumeSignupAccountActivation } = jiti("./signup-account-activation.ts");
const {
    inferListenerOnlySignupFromAcceptanceRows,
    resolveTrustedSignupAccountType,
    metadataClaimsCreatorEscalation,
} = jiti("./signup-account-type-trust.ts");
const { getSignupRequiredPolicyTypes, LEGAL_POLICY_VERSION } = jiti("./legal-policies.ts");
const { encodeSignupAccountTypeMarker } = jiti("./signup-account-type.ts");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LISTENER_USER = "11111111-1111-4111-8111-111111111111";

function listenerCapabilities() {
    return Promise.resolve({
        primaryRole: "listener",
        isAdmin: false,
        roles: ["listener"],
        isPlatformOwner: false,
    });
}

function createTrackingSupabase(overrides = {}) {
    const writes = [];
    const tables = overrides.tables || {};
    const chain = (table) => ({
        select() { return chain(table); },
        or() { return chain(table); },
        eq() { return chain(table); },
        in() { return chain(table); },
        limit() { return chain(table); },
        maybeSingle: async () => tables[table]?.maybeSingle ?? { data: null, error: null },
        single: async () => tables[table]?.single ?? { data: null, error: null },
        upsert: (payload, _opts) => {
            writes.push({ table, op: "upsert", payload });
            const tail = tables[table]?.upsert ?? { error: null, data: payload };
            return {
                select: () => ({
                    maybeSingle: async () => ({ data: tail.data ?? payload, error: tail.error ?? null }),
                    single: async () => ({ data: tail.data ?? payload, error: tail.error ?? null }),
                }),
                error: tail.error ?? null,
            };
        },
        update: (payload) => {
            writes.push({ table, op: "update", payload });
            return chain(table);
        },
        delete: () => chain(table),
    });
    return {
        writes,
        auth: {
            admin: {
                getUserById: async () => overrides.getUserById ?? {
                    data: { user: { email: "listener@example.com", user_metadata: {}, email_confirmed_at: "2020-01-01" } },
                },
                updateUserById: async () => ({ error: null }),
            },
        },
        from(table) { return chain(table); },
        rpc: async () => ({ data: { ok: false }, error: null }),
    };
}

// --- save-account-role authorization (no writes on deny) ---
for (const next of ["admin", "artist", "producer"]) {
    const supabase = createTrackingSupabase({
        tables: {
            founding_members: { maybeSingle: { data: null, error: null } },
        },
    });
    const denial = await authorizeSaveAccountRoleChange(
        supabase,
        LISTENER_USER,
        next,
        listenerCapabilities,
    );
    assert.equal(denial.ok, false, `listener -> ${next}`);
    assert.equal(denial.httpStatus, 403);
    assert.equal(typeof denial.body.error, "string");
    assert.ok(denial.body.error.length > 0);
    if (next !== "admin") {
        assert.match(denial.body.error, /cannot change|Listener accounts cannot/i);
    }
    assert.equal(
        supabase.writes.filter((w) => w.table === "profiles" || w.table === "user_roles").length,
        0,
        `no privileged writes after deny (${next})`,
    );
}

for (const next of ["artist", "producer"]) {
    const supabase = createTrackingSupabase({
        tables: {
            founding_members: {
                maybeSingle: { data: { user_id: LISTENER_USER }, error: null },
            },
        },
    });
    const denial = await authorizeSaveAccountRoleChange(
        supabase,
        LISTENER_USER,
        next,
        listenerCapabilities,
    );
    assert.equal(denial.ok, false, `founding listener -> ${next}`);
    assert.equal(denial.httpStatus, 403);
    assert.equal(denial.body.error, FOUNDING_MEMBER_SAVE_ACCOUNT_ROLE_DENIED_MESSAGE);
    assert.equal(
        supabase.writes.filter((w) => w.table === "profiles" || w.table === "user_roles").length,
        0,
        `no privileged writes after founding deny (${next})`,
    );
}

assert.ok(
    canSelfServiceChangeAccountType({
        currentPrimaryRole: "listener",
        nextAccountType: "admin",
        isPlatformOwner: false,
        isAdmin: false,
    }).ok === false,
);
assert.equal(
    canSelfServiceChangeAccountType({
        currentPrimaryRole: "listener",
        nextAccountType: "artist",
        isPlatformOwner: false,
        isAdmin: false,
    }).error,
    LISTENER_SELF_PROMOTE_BLOCKED_MESSAGE,
);

// --- DB permission contract (migration document, not live DB) ---
assertMigrationMatchesDocumentedContract(loadProfilePrivilegeMigrationSql(root));
assert.equal(AUTHENTICATED_USER_ROLES_INSERT_ALLOWED, false);
for (const col of PROFILE_PRIVILEGED_COLUMNS) {
    const sql = loadProfilePrivilegeMigrationSql(root);
    assert.ok(sql.includes(col), `migration references ${col}`);
}
assert.ok(
    isPrivilegeEscalationRejection({ message: "permission denied for table user_roles" }),
    "artist role insert surfaces as permission denied",
);
assert.ok(
    isPrivilegeEscalationRejection({ message: "permission denied for table profiles" }),
);

// --- signup legal / trust ---
const artistPolicies = getSignupRequiredPolicyTypes("artist");
assert.ok(artistPolicies.includes("creator_upload"));
assert.equal(
    inferListenerOnlySignupFromAcceptanceRows([
        { policy_type: "terms", policy_version: LEGAL_POLICY_VERSION },
        { policy_type: "privacy", policy_version: LEGAL_POLICY_VERSION },
    ]),
    true,
);
const trusted = await resolveTrustedSignupAccountType({
    supabase: createTrackingSupabase(),
    userId: LISTENER_USER,
    member: { social_link: encodeSignupAccountTypeMarker("artist"), invite_id: null },
    metadataRequestedAccountType: "admin",
});
assert.equal(trusted, "artist", "member marker beats hostile metadata");
assert.ok(
    metadataClaimsCreatorEscalation("listener", "artist"),
    "metadata escalation detected",
);

// --- applySignupAccountTypeGrants listener: no role writes ---
{
    const supabase = createTrackingSupabase({
        tables: {
            profiles: { maybeSingle: { data: { account_type: "listener", display_name: "L" }, error: null } },
        },
    });
    const result = await applySignupAccountTypeGrants({
        supabase,
        userId: LISTENER_USER,
        accountType: "listener",
    });
    assert.equal(result.status, "listener");
    assert.equal(supabase.writes.filter((w) => w.table === "user_roles").length, 0);
}

// --- resume activation: pending approval does not grant roles ---
{
    const supabase = createTrackingSupabase({
        tables: {
            profiles: {
                maybeSingle: { data: { account_type: "listener", display_name: "Pending" }, error: null },
            },
            founding_members: {
                maybeSingle: {
                    data: {
                        user_id: LISTENER_USER,
                        approval_status: "pending",
                        invite_id: "inv-1",
                        social_link: encodeSignupAccountTypeMarker("artist"),
                    },
                    error: null,
                },
            },
        },
        getUserById: {
            data: {
                user: {
                    email: "pending@example.com",
                    email_confirmed_at: "2020-01-01",
                    user_metadata: { requestedAccountType: "artist" },
                },
            },
        },
    });
    const resumed = await resumeSignupAccountActivation({
        supabase,
        userId: LISTENER_USER,
        email: "pending@example.com",
    });
    assert.equal(resumed.status, "pending_approval");
    const roleUpserts = supabase.writes.filter((w) => w.table === "user_roles" && w.op === "upsert");
    assert.equal(roleUpserts.length, 0);
}

// --- ensureProfileRow: untrusted metadata does not elevate account_type ---
{
    const upserts = [];
    const supabase = {
        auth: {
            admin: {
                getUserById: async () => ({
                    data: {
                        user: {
                            email: "meta@example.com",
                            user_metadata: {
                                displayName: "Meta",
                                role: "admin",
                                requestedAccountType: "artist",
                            },
                        },
                    },
                }),
            },
        },
        from(table) {
            if (table !== "profiles") return { select: () => ({ or: () => ({ maybeSingle: async () => ({ data: null }) }) }) };
            return {
                select: () => ({
                    or: () => ({
                        maybeSingle: async () => ({
                            data: { display_name: "Keep", account_type: "listener", avatar_url: null },
                        }),
                    }),
                }),
                upsert: (row) => {
                    upserts.push(row);
                    return Promise.resolve({ error: null });
                },
            };
        },
    };
    const fields = await ensureProfileRow(supabase, LISTENER_USER, {
        role: "admin",
        requestedAccountType: "artist",
    });
    assert.equal(fields.role, "listener");
    assert.equal(upserts.length, 1);
    assert.equal(upserts[0].account_type, "listener");
}

console.log("profile-privilege-negative.test.mjs PASS");