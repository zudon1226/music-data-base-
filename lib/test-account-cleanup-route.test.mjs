/**
 * Cleanup Center server behavior: real route + real service against an in-memory Supabase mock.
 * Covers unauthorized callers, preview-only dry runs, protected accounts, single-target deletion,
 * fresh server-side eligibility and the audit trail. Nothing touches a real database.
 * Run: node lib/test-account-cleanup-route.test.mjs
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const libDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(libDir, "..");
const mockDir = mkdtempSync(join(tmpdir(), "mdb-cleanup-route-"));

const OWNER = "00000000-0000-4000-8000-000000000001";
const LISTENER = "00000000-0000-4000-8000-000000000002";
const DISPOSABLE = "00000000-0000-4000-8000-000000000003";
const FOUNDING_LABELED_TEST = "00000000-0000-4000-8000-000000000004";
const ADMIN = "00000000-0000-4000-8000-000000000005";
const WITH_PAYOUT = "00000000-0000-4000-8000-000000000006";
const MANUALLY_PROTECTED = "00000000-0000-4000-8000-000000000007";
const OWNER_EMAIL = "owner@example.test";

writeFileSync(join(mockDir, "admin-auth.mjs"), `
const h = () => globalThis.__cleanupHarness;
export async function requirePlatformOwnerUserId(userId) {
    return userId === h().ownerId ? { ok: true, userId } : { ok: false, status: 403, error: "Platform owner access required." };
}
export async function isAdminUserId(userId) {
    return h().adminIds.has(userId);
}
`);
writeFileSync(join(mockDir, "request-auth.mjs"), `
export function getSessionTokensFromRecord() { return {}; }
export async function requireMatchingUserId(_request, _route, userId) {
    return globalThis.__cleanupHarness.sessionUserId && globalThis.__cleanupHarness.sessionUserId === userId
        ? { ok: true, userId }
        : { ok: false, status: 401, error: "Session required." };
}
`);
writeFileSync(join(mockDir, "server-supabase.mjs"), `
export const PLATFORM_OWNER_EMAIL = ${JSON.stringify(OWNER_EMAIL)};
export function isPlatformOwnerEmail(email) { return String(email || "").trim().toLowerCase() === PLATFORM_OWNER_EMAIL; }
export function getErrorMessage(error) { return error instanceof Error ? error.message : String(error?.message || error); }
export function isUuid(value) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || "")); }
export function getSupabaseServerClient() { return globalThis.__cleanupHarness.supabase; }
export async function safeSelect(query) { const result = await query; return result.error ? [] : (result.data || []); }
`);

const jiti = require("jiti")(import.meta.url, {
    alias: {
        "@/lib/admin-auth": join(mockDir, "admin-auth.mjs"),
        "@/lib/request-auth": join(mockDir, "request-auth.mjs"),
        "@/lib/server-supabase": join(mockDir, "server-supabase.mjs"),
        "@": repoRoot,
    },
});

function createSupabaseMock(db) {
    const deletedUserIds = [];
    let logSeq = 0;
    function from(table) {
        const state = { filters: [], inFilter: null, head: false, insert: null };
        const matching = () => (db[table] || [])
            .filter((row) => state.filters.every(([column, value]) => row[column] === value))
            .filter((row) => !state.inFilter || state.inFilter[1].includes(row[state.inFilter[0]]));
        const resolve = (single) => {
            if (state.insert) {
                const row = { id: `log-${++logSeq}`, ...state.insert };
                (db[table] ||= []).push(row);
                return { data: single ? { id: row.id } : [row], error: null };
            }
            const rows = matching();
            if (state.head) return { data: null, count: rows.length, error: null };
            return { data: single ? rows[0] || null : rows, error: null };
        };
        const builder = {
            select(_columns, options = {}) { state.head = Boolean(options.head); return builder; },
            eq(column, value) { state.filters.push([column, value]); return builder; },
            in(column, values) { state.inFilter = [column, values]; return builder; },
            limit() { return builder; },
            insert(row) { state.insert = row; return builder; },
            maybeSingle() { return Promise.resolve(resolve(true)); },
            then(onFulfilled, onRejected) { return Promise.resolve(resolve(false)).then(onFulfilled, onRejected); },
        };
        return builder;
    }
    return {
        deletedUserIds,
        from,
        storage: { from: () => ({ list: async () => ({ data: [], error: null }) }) },
        auth: {
            admin: {
                async getUserById(id) {
                    const user = db.users.find((row) => row.id === id);
                    return user ? { data: { user }, error: null } : { data: { user: null }, error: { message: "not found" } };
                },
                async listUsers() { return { data: { users: db.users }, error: null }; },
                async deleteUser(id) { deletedUserIds.push(id); return { error: null }; },
            },
        },
    };
}

function authUser(id, email) {
    return { id, email, created_at: "2026-12-01T00:00:00Z", email_confirmed_at: "2026-12-01T00:00:00Z", user_metadata: {}, app_metadata: {} };
}

function freshHarness({ sessionUserId = OWNER } = {}) {
    const db = {
        users: [
            authUser(OWNER, OWNER_EMAIL),
            authUser(LISTENER, "listener@example.test"),
            authUser(DISPOSABLE, "probe-disposable@example.test"),
            authUser(FOUNDING_LABELED_TEST, "probe-founding@example.test"),
            authUser(ADMIN, "probe-admin@example.test"),
            authUser(WITH_PAYOUT, "probe-payout@example.test"),
            authUser(MANUALLY_PROTECTED, "probe-protected@example.test"),
        ],
        profiles: [
            { id: ADMIN, user_id: ADMIN, display_name: "Probe Admin", account_type: "admin", is_admin: true },
        ],
        founding_members: [
            { user_id: FOUNDING_LABELED_TEST, approval_status: "approved", founding_role: "founding_artist" },
        ],
        test_account_review_labels: [
            { user_id: FOUNDING_LABELED_TEST, label: "confirmed_test_account", notes: "" },
            { user_id: MANUALLY_PROTECTED, label: "protected_real_user", notes: "" },
        ],
        payouts: [{ user_id: WITH_PAYOUT }],
        songs: [],
        test_account_cleanup_logs: [],
    };
    const supabase = createSupabaseMock(db);
    globalThis.__cleanupHarness = { ownerId: OWNER, adminIds: new Set([OWNER, ADMIN]), sessionUserId, supabase };
    return { db, supabase };
}

const route = jiti("./../app/api/launch/test-account-cleanup/route.ts");

function post(body) {
    return route.POST(new Request("http://localhost/api/launch/test-account-cleanup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
    }));
}

const deleteBody = (targetUserId, extra = {}) => ({ userId: OWNER, action: "delete", targetUserId, confirmed: true, confirmText: "DELETE", ...extra });

try {
    // --- Unauthorized callers are rejected before any work or audit write ---
    {
        const { db, supabase } = freshHarness({ sessionUserId: "" });
        const response = await post(deleteBody(DISPOSABLE));
        assert.equal(response.status, 401);
        assert.deepEqual(supabase.deletedUserIds, []);
        assert.equal(db.test_account_cleanup_logs.length, 0);
    }
    {
        const { db, supabase } = freshHarness({ sessionUserId: LISTENER });
        const response = await post(deleteBody(DISPOSABLE, { userId: LISTENER }));
        assert.equal(response.status, 403, "signed-in non-owner is forbidden");
        assert.deepEqual(supabase.deletedUserIds, []);
        assert.equal(db.test_account_cleanup_logs.length, 0);
        const listResponse = await route.GET(new Request(`http://localhost/api/launch/test-account-cleanup?userId=${LISTENER}`));
        assert.equal(listResponse.status, 403, "non-owner cannot list review accounts");
    }
    {
        const { supabase } = freshHarness({ sessionUserId: ADMIN });
        const response = await post(deleteBody(DISPOSABLE, { userId: ADMIN }));
        assert.equal(response.status, 403, "an admin who is not the platform owner is forbidden");
        assert.deepEqual(supabase.deletedUserIds, []);
    }

    // --- Dry run is preview-only ---
    {
        const { db, supabase } = freshHarness();
        const response = await post({ userId: OWNER, action: "dry-run", targetUserId: DISPOSABLE });
        assert.equal(response.status, 200);
        const payload = await response.json();
        assert.equal(payload.result.preview.safeToDelete, true);
        assert.deepEqual(supabase.deletedUserIds, [], "dry run never deletes");
        assert.equal(db.users.length, 7);
        assert.deepEqual(db.test_account_cleanup_logs.map((row) => [row.action, row.result]), [["dry_run", "success"]]);
    }

    // --- Deletion requires explicit confirmation and a single target ---
    {
        const { supabase } = freshHarness();
        for (const body of [
            deleteBody(DISPOSABLE, { confirmed: false }),
            deleteBody(DISPOSABLE, { confirmText: "delete" }),
            deleteBody(DISPOSABLE, { confirmText: "" }),
        ]) {
            const response = await post(body);
            assert.equal(response.status, 400, "missing confirmation is rejected");
        }
        for (const targetUserId of [[DISPOSABLE, LISTENER], `${DISPOSABLE},${LISTENER}`, ""]) {
            const response = await post(deleteBody(targetUserId));
            assert.equal(response.status, 400, "bulk or malformed targets are rejected");
        }
        const bulkField = await post({ ...deleteBody(""), targetUserIds: [DISPOSABLE, LISTENER] });
        assert.equal(bulkField.status, 400, "a bulk targetUserIds field is ignored, not honored");
        assert.deepEqual(supabase.deletedUserIds, []);
    }

    // --- Protected accounts are never deletable; labels never override protection ---
    for (const [target, reason] of [
        [OWNER, /owner/i],
        [FOUNDING_LABELED_TEST, /Approved founding/],
        [ADMIN, /admin/i],
        [WITH_PAYOUT, /payout/],
        [MANUALLY_PROTECTED, /protected real user/],
    ]) {
        const { db, supabase } = freshHarness();
        const response = await post(deleteBody(target));
        assert.equal(response.status, 409, `protected target ${target} is blocked`);
        const payload = await response.json();
        assert.match(payload.result.message, reason);
        assert.deepEqual(supabase.deletedUserIds, []);
        assert.deepEqual(db.test_account_cleanup_logs.map((row) => [row.action, row.result]), [["delete", "blocked"]]);
    }

    // --- Eligibility is recomputed at delete time, not trusted from the earlier preview ---
    {
        const { db, supabase } = freshHarness();
        const preview = await (await post({ userId: OWNER, action: "dry-run", targetUserId: DISPOSABLE })).json();
        assert.equal(preview.result.preview.safeToDelete, true);
        db.songs.push({ user_id: DISPOSABLE });
        const response = await post(deleteBody(DISPOSABLE));
        assert.equal(response.status, 409, "new upload after the preview blocks deletion");
        assert.deepEqual(supabase.deletedUserIds, []);
    }

    // --- An eligible single account is deleted exactly once and audited (mock client only) ---
    {
        const { db, supabase } = freshHarness();
        const response = await post(deleteBody(DISPOSABLE));
        assert.equal(response.status, 200);
        assert.deepEqual(supabase.deletedUserIds, [DISPOSABLE]);
        const log = db.test_account_cleanup_logs.at(-1);
        assert.deepEqual([log.action, log.result, log.target_user_id, log.owner_user_id], ["delete", "success", DISPOSABLE, OWNER]);
    }
}
finally {
    delete globalThis.__cleanupHarness;
    rmSync(mockDir, { recursive: true, force: true });
}

console.log("test-account-cleanup-route.test.mjs PASS");
