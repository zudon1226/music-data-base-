/**
 * Route-level needs_legal gate for POST /api/signup/resume-activation (harness, no network/DB).
 * listUserLegalAcceptances is mocked to return [] at the legal-acceptance-service boundary.
 *
 * Run: node --import ./scripts/register-signup-resume-route-harness.mjs lib/signup-resume-needs-legal-route.test.mjs
 */
import assert from "node:assert/strict";
import { SIGNUP_HARNESS_USER_ID } from "../scripts/signup-resume-route-harness-loader.mjs";

globalThis.__mdbSignupResumeRouteProbe = { writes: [] };

const { POST } = await import("../app/api/signup/resume-activation/route.ts");

function creatorRoleWrites(probe) {
    return probe.writes.filter((w) => {
        if (w.table !== "user_roles") return false;
        const row = w.row || {};
        const role = String(row.role || "").toLowerCase();
        return role && role !== "listener";
    });
}

function creatorAccountTypeWrites(probe) {
    return probe.writes.filter((w) => {
        if (w.table !== "profiles") return false;
        const type = String(w.row?.account_type || "").toLowerCase();
        return type && type !== "listener";
    });
}

const response = await POST(new Request("http://127.0.0.1/api/signup/resume-activation", {
    method: "POST",
    headers: {
        "content-type": "application/json",
        authorization: "Bearer isolated-test-session",
    },
    body: JSON.stringify({
        userId: SIGNUP_HARNESS_USER_ID,
        accessToken: "tok",
    }),
}));

const payload = await response.json();
assert.equal(response.status, 200);
assert.equal(payload.ok, true);
assert.equal(payload.status, "needs_legal");
assert.equal(creatorRoleWrites(globalThis.__mdbSignupResumeRouteProbe).length, 0);
assert.equal(creatorAccountTypeWrites(globalThis.__mdbSignupResumeRouteProbe).length, 0);

console.log("signup-resume-needs-legal-route.test.mjs PASS");