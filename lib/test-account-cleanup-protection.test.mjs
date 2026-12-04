/**
 * Cleanup Center founding-protection classification.
 * Run: node --import ./scripts/register-cleanup-protection-test.mjs lib/test-account-cleanup-protection.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
    LEGAL_ACCEPTANCE_RULE_ID,
    RESOLVED_SUPPORT_TICKET_RULE_ID,
    RESOLVED_SUPPORT_TICKET_STATUSES,
    UNRESOLVED_SUPPORT_TICKET_RULE_ID,
    UNRESOLVED_SUPPORT_TICKET_STATUSES,
    CLEANUP_DEPENDENCY_RULES,
    cleanupForeignKeyCoverage,
    preservationRulesToQuery,
    preservationRulesToVerify,
    readDependencyCount,
} from "./test-account-cleanup-dependencies.ts";
import { SUPPORT_TICKET_STATUSES } from "./support-tickets.ts";
import {
    APPROVED_FOUNDING_CLEANUP_BLOCK_REASON,
    buildCleanupBlockReasons,
    foundingCleanupBlockReason,
} from "./test-account-cleanup-protection.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const service = readFileSync(path.join(root, "lib/test-account-cleanup-service.ts"), "utf8");
const zeroActivity = {
    uploadsCount: 0,
    playlistsCount: 0,
    followersCount: 0,
    purchasesCount: 0,
    payoutsCount: 0,
};

function decision(overrides = {}) {
    return buildCleanupBlockReasons({
        isPlatformOwner: false,
        isRecognizedRealUser: false,
        isAdminUser: false,
        profile: { is_admin: false, account_type: "artist" },
        founding: null,
        manualLabel: null,
        counts: zeroActivity,
        ...overrides,
    });
}

const invitedFoundingArtist = {
    approval_status: "approved",
    founding_role: "founding_artist",
    invite_id: "11111111-1111-4111-8111-111111111111",
    social_link: "mdb_signup_account_type=artist",
};

const ordinaryArtist = {
    approval_status: "approved",
    founding_role: "founding_artist",
    invite_id: null,
    social_link: "mdb_signup_account_type=artist",
};

const ordinaryProducer = {
    approval_status: "approved",
    founding_role: "founding_producer",
    invite_id: null,
    social_link: "mdb_signup_account_type=producer",
};

const listenerAccess = {
    approval_status: "approved",
    founding_role: "founding_artist",
    invite_id: null,
    social_link: "mdb_signup_account_type=listener",
};

assert.equal(foundingCleanupBlockReason(invitedFoundingArtist), APPROVED_FOUNDING_CLEANUP_BLOCK_REASON);
assert.equal(
    foundingCleanupBlockReason({
        ...invitedFoundingArtist,
        founding_role: "founding_producer",
        social_link: "mdb_signup_account_type=producer",
    }),
    APPROVED_FOUNDING_CLEANUP_BLOCK_REASON,
);
assert.equal(
    foundingCleanupBlockReason({
        ...invitedFoundingArtist,
        founding_role: "founding_podcaster",
        social_link: "https://example.com/founder",
    }),
    APPROVED_FOUNDING_CLEANUP_BLOCK_REASON,
);

assert.equal(foundingCleanupBlockReason(ordinaryArtist), null);
assert.equal(foundingCleanupBlockReason(ordinaryProducer), null);
assert.equal(foundingCleanupBlockReason({
    ...ordinaryArtist,
    social_link: "mdb_signup_account_type=artist_producer",
}), null);
assert.equal(foundingCleanupBlockReason(listenerAccess), null);
assert.equal(foundingCleanupBlockReason({
    ...invitedFoundingArtist,
    approval_status: "pending",
}), null);
assert.equal(foundingCleanupBlockReason({
    ...invitedFoundingArtist,
    approval_status: "rejected",
}), null);
assert.equal(foundingCleanupBlockReason(null), null);
assert.equal(foundingCleanupBlockReason({
    approval_status: "approved",
    founding_role: "founding_artist",
    invite_id: "",
    social_link: "mdb_signup_account_type=artist",
}), null);

const protectedFounding = decision({
    profile: { is_admin: false, account_type: "artist" },
    founding: invitedFoundingArtist,
    manualLabel: "confirmed_test_account",
});
assert.equal(protectedFounding.isProtected, true);
assert.deepEqual(protectedFounding.blockReasons, [APPROVED_FOUNDING_CLEANUP_BLOCK_REASON]);
assert.equal(protectedFounding.protectedStatus, "Protected");

const disposableArtist = decision({
    profile: { is_admin: false, account_type: "artist" },
    founding: ordinaryArtist,
    manualLabel: "confirmed_test_account",
});
assert.equal(disposableArtist.isProtected, false);
assert.deepEqual(disposableArtist.blockReasons, []);
assert.equal(disposableArtist.protectedStatus, "Confirmed test account");

const disposableListener = decision({
    profile: { is_admin: false, account_type: "listener" },
    founding: listenerAccess,
});
assert.equal(disposableListener.isProtected, false);
assert.deepEqual(disposableListener.blockReasons, []);

const disposableWithUploads = decision({
    founding: ordinaryProducer,
    counts: { ...zeroActivity, uploadsCount: 2 },
});
assert.equal(disposableWithUploads.isProtected, true);
assert.deepEqual(disposableWithUploads.blockReasons, ["Account owns 2 upload(s)"]);
assert.equal(disposableWithUploads.blockReasons.includes(APPROVED_FOUNDING_CLEANUP_BLOCK_REASON), false);

const foundingWithActivity = decision({
    founding: invitedFoundingArtist,
    counts: { ...zeroActivity, playlistsCount: 1, payoutsCount: 1 },
});
assert.equal(foundingWithActivity.isProtected, true);
assert.ok(foundingWithActivity.blockReasons.includes(APPROVED_FOUNDING_CLEANUP_BLOCK_REASON));
assert.ok(foundingWithActivity.blockReasons.includes("Account owns 1 playlist(s)"));
assert.ok(foundingWithActivity.blockReasons.includes("Account has 1 payout record(s)"));

const ownerStillProtected = decision({
    isPlatformOwner: true,
    isRecognizedRealUser: true,
    founding: ordinaryArtist,
});
assert.equal(ownerStillProtected.isProtected, true);
assert.ok(ownerStillProtected.blockReasons.includes("Platform owner account is permanently protected"));
assert.equal(ownerStillProtected.blockReasons.includes(APPROVED_FOUNDING_CLEANUP_BLOCK_REASON), false);

const manualRealUser = decision({
    founding: listenerAccess,
    manualLabel: "protected_real_user",
});
assert.deepEqual(manualRealUser.blockReasons, ["Manually marked as protected real user"]);

const adminStillProtected = decision({
    isAdminUser: true,
    profile: { is_admin: true, account_type: "admin" },
    founding: ordinaryProducer,
});
assert.ok(adminStillProtected.blockReasons.includes("Admin account is protected"));
assert.ok(adminStillProtected.blockReasons.includes("Profile is marked as admin"));
assert.equal(adminStillProtected.blockReasons.includes(APPROVED_FOUNDING_CLEANUP_BLOCK_REASON), false);

assert.match(service, /buildCleanupBlockReasons\(/);
assert.match(service, /invite_id,social_link/);
assert.equal(service.includes('if (founding?.approval_status === "approved")'), false);
assert.match(service, /Approved invited founding artists and producers are protected/);
assert.match(
    readFileSync(path.join(root, "lib/test-account-cleanup-protection.ts"), "utf8"),
    /isFoundingCohortMemberRecord/,
);

const ticketMigration = readFileSync(path.join(root, "supabase/migrations/202609131400_public_beta_support_tickets.sql"), "utf8");
assert.match(ticketMigration, /status in \('new', 'reviewing', 'need_more_info', 'fixed', 'closed'\)/);
assert.match(ticketMigration, /new\.status in \('fixed', 'closed'\)/);
assert.deepEqual(
    [...UNRESOLVED_SUPPORT_TICKET_STATUSES, ...RESOLVED_SUPPORT_TICKET_STATUSES].sort(),
    [...SUPPORT_TICKET_STATUSES].sort(),
);
assert.equal(UNRESOLVED_SUPPORT_TICKET_STATUSES.includes("fixed"), false);
assert.equal(UNRESOLVED_SUPPORT_TICKET_STATUSES.includes("closed"), false);

const unresolvedTickets = decision({
    preservation: {
        counts: { [UNRESOLVED_SUPPORT_TICKET_RULE_ID]: 1 },
        unverified: [],
        privateStorageObjects: 0,
    },
});
assert.equal(unresolvedTickets.isProtected, true);
assert.deepEqual(unresolvedTickets.blockReasons, ["Account has 1 unresolved support ticket(s)"]);

const legalHold = decision({
    preservation: {
        counts: { [LEGAL_ACCEPTANCE_RULE_ID]: 2 },
        unverified: [],
        privateStorageObjects: 0,
    },
});
assert.equal(legalHold.isProtected, true);
assert.match(legalHold.blockReasons[0], /legal acceptance audit record/);

const resolvedStillBlocked = decision({
    preservation: {
        counts: { [RESOLVED_SUPPORT_TICKET_RULE_ID]: 1 },
        unverified: [],
        privateStorageObjects: 0,
    },
});
assert.equal(resolvedStillBlocked.isProtected, true);
assert.match(resolvedStillBlocked.blockReasons[0], /without an approved policy/);

const unverifiedBlocks = decision({
    preservation: { counts: {}, unverified: ["support_tickets.user_id"], privateStorageObjects: 0 },
});
assert.equal(unverifiedBlocks.isProtected, true);

for (const failure of [
    null,
    undefined,
    { error: { message: "permission denied" }, count: 0 },
    { error: { message: "relation does not exist" }, count: null },
    { count: null },
    { count: undefined },
    { error: null },
]) {
    const read = readDependencyCount(failure);
    assert.equal(read.verified, false);
    assert.equal(read.count, 0);
}
assert.deepEqual(readDependencyCount({ count: 0 }), { count: 0, verified: true });
assert.equal(service.includes("if (result.error) return 0"), false);
assert.match(service, /readDependencyCount/);
assert.equal(preservationRulesToVerify().some((rule) => rule.table === "songs"), true);
assert.equal(preservationRulesToVerify().some((rule) => rule.table === "albums"), true);
assert.equal(preservationRulesToVerify().some((rule) => rule.table === "legal_acceptances"), true);
assert.equal(preservationRulesToVerify().some((rule) => rule.id === "sponsor-applications-user"), true);
assert.equal(preservationRulesToQuery().some((rule) => rule.table === "albums"), false);
assert.equal(preservationRulesToQuery().some((rule) => rule.table === "legal_acceptances"), true);
const failedSongs = decision({
    counts: zeroActivity,
    preservation: { counts: { songs: 0 }, unverified: ["songs.user_id"], privateStorageObjects: 0 },
});
assert.equal(failedSongs.isProtected, true);
assert.match(failedSongs.blockReasons.join(" "), /could not verify/i);

const legalRule = CLEANUP_DEPENDENCY_RULES.find((rule) => rule.id === LEGAL_ACCEPTANCE_RULE_ID);
assert.equal(legalRule.classification, "must-block");
assert.equal(legalRule.onDelete, "CASCADE");
const profileRule = CLEANUP_DEPENDENCY_RULES.find((rule) => rule.id === "profiles");
assert.equal(profileRule.classification, "cascade-safe");
assert.equal(preservationRulesToQuery().some((rule) => rule.table === "legal_acceptances"), true);
assert.equal(preservationRulesToQuery().some((rule) => rule.classification === "cascade-safe"), false);
assert.equal(service.includes('from("legal_acceptances").delete'), false);
assert.equal(service.includes('from("legal_acceptances").update'), false);

const deleteFunction = service.slice(
    service.indexOf("export async function deleteTestAccount"),
    service.indexOf("export async function setTestAccountReviewLabel"),
);
assert.equal(deleteFunction.includes("auth.admin.deleteUser"), false);
assert.match(deleteFunction, /CLEANUP_DELETE_DISABLED_REASON/);
assert.ok(deleteFunction.indexOf("!revalidated.safeToDelete") > deleteFunction.indexOf("!preview.safeToDelete"));
assert.match(service, /countPreservationDependencies\(supabase, user\.id\)/);
assert.match(service, /preservationRulesToVerify/);
assert.equal(service.includes("isAdminUserId"), false);

function latestAuthUserForeignKeys() {
    const migrations = path.join(root, "supabase/migrations");
    const keys = new Map();
    for (const file of readdirSync(migrations).filter((name) => name.endsWith(".sql")).sort()) {
        let table = "";
        for (const line of readFileSync(path.join(migrations, file), "utf8").split(/\n/)) {
            const create = line.match(/create table if not exists public\.([a-z0-9_]+)/i);
            if (create) table = create[1];
            const alter = line.match(/alter table(?: only)? public\.([a-z0-9_]+)/i);
            if (alter) table = alter[1];
            if (!/references\s+auth\.users/i.test(line)) continue;
            const columnMatch = line.match(/foreign key\s*\(([a-z0-9_]+)\)|([a-z0-9_]+)\s+uuid/i);
            const column = columnMatch?.[1] || columnMatch?.[2];
            if (!table || !column) continue;
            const onDelete = /on delete set null/i.test(line) ? "SET NULL" : /on delete cascade/i.test(line) ? "CASCADE" : "UNKNOWN";
            keys.set(`${table}.${column}`, { table, column, onDelete });
        }
    }
    return [...keys.values()];
}

const foreignKeys = latestAuthUserForeignKeys();
assert.equal(cleanupForeignKeyCoverage(foreignKeys).join(","), "");
for (const table of ["content_comments", "notifications", "user_hidden_content", "legal_acceptances"]) {
    const rule = CLEANUP_DEPENDENCY_RULES.find((item) => item.table === table && item.column === "user_id");
    assert.equal(rule.classification, "must-block");
}
assert.equal(CLEANUP_DEPENDENCY_RULES.find((rule) => rule.id === "profiles").classification, "cascade-safe");
assert.equal(foreignKeys.some((key) => key.table === "content_comments"), true);

console.log("PASS cleanup founding protection classification");
