/**
 * Route-level privilege tests for POST /api/producers (isolated harness, no network/DB).
 * Run: node --import ./scripts/register-producers-route-harness.mjs lib/producers-route-privilege.test.mjs
 */
import assert from "node:assert/strict";
import {
    PRODUCERS_HARNESS_OTHER_USER_ID,
    PRODUCERS_HARNESS_PERSONA_FOUNDING_LISTENER,
    PRODUCERS_HARNESS_PERSONA_PLATFORM_OWNER,
    PRODUCERS_HARNESS_PERSONA_UNCONFIRMED_OWNER_EMAIL,
    PRODUCERS_HARNESS_USER_ID,
} from "../scripts/producers-route-harness-loader.mjs";

globalThis.__mdbProducersRouteProbe = { writes: [] };

const { POST } = await import("../app/api/producers/route.ts");

function jsonRequest(body, headers = {}) {
    return new Request("http://127.0.0.1/api/producers", {
        method: "POST",
        headers: {
            "content-type": "application/json",
            authorization: "Bearer isolated-test-session",
            ...headers,
        },
        body: JSON.stringify(body),
    });
}

function privilegedWrites(probe) {
    return probe.writes.filter((w) => w.table === "profiles" || w.table === "user_roles");
}

async function post(body, headers) {
    const response = await POST(jsonRequest(body, headers));
    const payload = await response.json().catch(() => ({}));
    return { status: response.status, payload };
}

function resetProbe() {
    globalThis.__mdbProducersRouteProbe = { writes: [] };
}

function setHarnessPersona(persona) {
    globalThis.__mdbProducersRouteHarness = { persona };
}

function clearHarnessPersona() {
    delete globalThis.__mdbProducersRouteHarness;
}

// --- save-account-role denials (listener) ---
for (const accountType of ["admin", "artist", "producer"]) {
    resetProbe();
    const result = await post({
        action: "save-account-role",
        userId: PRODUCERS_HARNESS_USER_ID,
        accountType,
        accessToken: "tok",
    });
    assert.equal(result.status, 403, `listener -> ${accountType} status`);
    assert.equal(typeof result.payload.error, "string");
    assert.ok(result.payload.error.length > 0);
    assert.equal(privilegedWrites(globalThis.__mdbProducersRouteProbe).length, 0, `no privileged writes (${accountType})`);
}

// --- auth failures before writes ---
resetProbe();
const missingAuth = await post({
    action: "save-account-role",
    userId: PRODUCERS_HARNESS_USER_ID,
    accountType: "artist",
}, { authorization: "" });
assert.equal(missingAuth.status, 401);
assert.match(String(missingAuth.payload.error || ""), /authorization|token|user id/i);
assert.equal(privilegedWrites(globalThis.__mdbProducersRouteProbe).length, 0);

resetProbe();
const mismatch = await post({
    action: "save-account-role",
    userId: PRODUCERS_HARNESS_OTHER_USER_ID,
    accountType: "artist",
    accessToken: "tok",
});
assert.equal(mismatch.status, 403);
assert.match(String(mismatch.payload.error || ""), /does not match/i);
assert.equal(privilegedWrites(globalThis.__mdbProducersRouteProbe).length, 0);

resetProbe();
const badId = await post({
    action: "save-account-role",
    userId: "not-a-uuid",
    accountType: "listener",
    accessToken: "tok",
});
assert.equal(badId.status, 400);
assert.equal(privilegedWrites(globalThis.__mdbProducersRouteProbe).length, 0);

// --- authorized listener self save (no promotion) ---
resetProbe();
const allowed = await post({
    action: "save-account-role",
    userId: PRODUCERS_HARNESS_USER_ID,
    accountType: "listener",
    skipProducerProfile: true,
    accessToken: "tok",
});
assert.equal(allowed.status, 200);
assert.equal(allowed.payload.ok, true);
assert.equal(allowed.payload.accountType, "listener");
const privileged = privilegedWrites(globalThis.__mdbProducersRouteProbe);
assert.ok(privileged.some((w) => w.table === "profiles" && w.row?.account_type === "listener"));
assert.equal(privileged.filter((w) => w.table === "user_roles").length, 0);
for (const row of privileged.filter((w) => w.table === "profiles")) {
    assert.notEqual(row.row?.is_admin, true);
    assert.notEqual(row.row?.account_type, "admin");
    assert.notEqual(row.row?.account_type, "artist");
    assert.notEqual(row.row?.account_type, "producer");
}

// --- founding member: save-account-role blocked before privileged writes ---
setHarnessPersona(PRODUCERS_HARNESS_PERSONA_FOUNDING_LISTENER);
for (const accountType of ["artist", "producer"]) {
    resetProbe();
    const foundingDeny = await post({
        action: "save-account-role",
        userId: PRODUCERS_HARNESS_USER_ID,
        accountType,
        accessToken: "tok",
    });
    assert.equal(foundingDeny.status, 403, `founding listener -> ${accountType}`);
    assert.match(
        String(foundingDeny.payload.error || ""),
        /Founding roles are assigned by invite/i,
    );
    assert.equal(privilegedWrites(globalThis.__mdbProducersRouteProbe).length, 0);
}
clearHarnessPersona();

// --- platform owner: authorized admin promotion path ---
setHarnessPersona(PRODUCERS_HARNESS_PERSONA_PLATFORM_OWNER);
resetProbe();
const ownerSave = await post({
    action: "save-account-role",
    userId: PRODUCERS_HARNESS_USER_ID,
    accountType: "producer",
    skipProducerProfile: true,
    accessToken: "tok",
});
assert.equal(ownerSave.status, 200);
assert.equal(ownerSave.payload.ok, true);
assert.equal(ownerSave.payload.accountType, "admin");
const ownerPrivileged = privilegedWrites(globalThis.__mdbProducersRouteProbe);
const profileUpserts = ownerPrivileged.filter((w) => w.table === "profiles" && w.op === "upsert");
assert.ok(profileUpserts.length >= 1, "platform owner profile upsert");
assert.ok(profileUpserts.some((w) => w.row?.account_type === "admin" && w.row?.is_admin === true));
const roleUpserts = ownerPrivileged.filter((w) => w.table === "user_roles" && w.op === "upsert");
assert.equal(roleUpserts.length, 1, "platform owner user_roles upsert");
assert.equal(roleUpserts[0].row?.role, "admin");
clearHarnessPersona();

// --- owner address without a confirmed email is not the owner ---
setHarnessPersona(PRODUCERS_HARNESS_PERSONA_UNCONFIRMED_OWNER_EMAIL);
for (const accountType of ["admin", "producer"]) {
    resetProbe();
    const unconfirmed = await post({
        action: "save-account-role",
        userId: PRODUCERS_HARNESS_USER_ID,
        accountType,
        skipProducerProfile: true,
        accessToken: "tok",
    });
    assert.equal(unconfirmed.status, 403, `unconfirmed owner email -> ${accountType}`);
    assert.equal(privilegedWrites(globalThis.__mdbProducersRouteProbe).length, 0, `no privileged writes (${accountType})`);
}
clearHarnessPersona();

// --- upsert-profile regression ---
resetProbe();
const upsert = await post({
    action: "upsert-profile",
    userId: PRODUCERS_HARNESS_USER_ID,
    name: "Studio One",
    accessToken: "tok",
});
assert.equal(upsert.status, 200);
assert.ok(upsert.payload.profile);
const producerWrites = globalThis.__mdbProducersRouteProbe.writes.filter((w) => w.table === "producer_profiles");
assert.equal(producerWrites.length, 1);
assert.equal(privilegedWrites(globalThis.__mdbProducersRouteProbe).length, 0);

console.log("producers-route-privilege.test.mjs PASS");