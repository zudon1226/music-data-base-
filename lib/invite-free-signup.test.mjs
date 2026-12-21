/**
 * Registration needs no invite code for Listener, Artist, Producer (incl. Artist & Producer) or Podcaster.
 * Run: node lib/invite-free-signup.test.mjs
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTsJiti } from "./test-ts-jiti.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(path.join(root, rel), "utf8");
const jiti = createTsJiti();

const { SIGNUP_ACCOUNT_TYPES } = jiti("./signup-account-type.ts");
const { getSignupRequiredPolicyTypes } = jiti("./legal-policies.ts");
const { buildSignupUserMetadata } = jiti("./auth-user-metadata.ts");
const { isSelfServeCreatorSignupType } = jiti("./creator-self-signup.ts");

// --- All four public account types are offered, each with normal legal requirements only ---
for (const type of ["listener", "artist", "producer", "podcaster"]) {
    assert.ok(SIGNUP_ACCOUNT_TYPES.includes(type), `${type} is a signup account type`);
    const policies = getSignupRequiredPolicyTypes(type);
    assert.ok(policies.includes("terms"), `${type} accepts terms`);
    assert.ok(policies.includes("privacy"), `${type} accepts privacy`);
    assert.equal(policies.some((policy) => /invite/i.test(policy)), false);
    const metadata = buildSignupUserMetadata({ displayName: "New", requestedAccountType: type });
    assert.equal(metadata.role, "listener", "role authorization still starts every signup as listener");
    assert.equal(metadata.pendingInviteCode || "", "", "signup sends no invite code");
}
for (const type of ["artist", "producer", "artist_producer"]) {
    assert.equal(isSelfServeCreatorSignupType(type), true, `${type} activates after email confirmation`);
}
assert.equal(isSelfServeCreatorSignupType("podcaster"), false, "Podcaster publishing still waits for admin approval");

// --- Signup UI: no invite inputs, Podcaster invite hint, or invite API calls ---
{
    const page = read("app/page.tsx");
    assert.equal(page.includes('name="inviteCode"'), false, "no invite input on the signup form");
    assert.equal(page.includes("data-podcaster-invite-hint"), false, "no Podcaster invite hint");
    assert.equal(page.includes("/api/founding-invites/"), false, "signup never validates or redeems invites");
    assert.equal(page.includes("pendingInviteCode"), false, "signup metadata carries no invite code");
    assert.equal(page.includes("authInviteCode"), false);
    assert.equal(page.includes("handleGateRedeemInvite"), false);
    const signupCopy = read("lib/public-signup-audience.ts");
    assert.match(signupCopy, /LISTENER_SIGNUP_SUBTITLE =\s*"[^"]*No invite code required/, "Listener signup copy states no invite is required");
    assert.match(signupCopy, /CREATOR_SIGNUP_SUBTITLE =\s*"[^"]*No invite code required/, "creator signup copy states no invite is required");
    assert.ok(page.includes("LISTENER_SIGNUP_SUBTITLE") && page.includes("<CreatorSignupIntro/>"), "both signup forms render that copy");
    assert.ok(page.includes('data-signup-account-type="true"'), "account type choice is still shown");
    assert.ok(page.includes("buildSignupLegalAcceptances(signupAccountType"), "terms acceptance still enforced");
    assert.ok(page.includes("/api/legal/validate-signup"), "legal validation still runs before signUp");
    assert.ok(page.includes("Confirm your email"), "email confirmation messaging preserved");
}

// --- Gate: no invite redeem form ---
{
    const gate = read("components/founding-member-gate.tsx");
    assert.doesNotMatch(gate, /inviteCode|onRedeemInvite|redeem/i);
}

// --- Server: obsolete invite validation and redemption removed ---
{
    assert.equal(existsSync(path.join(root, "app/api/founding-invites/validate/route.ts")), false);
    assert.equal(existsSync(path.join(root, "app/api/founding-invites/redeem/route.ts")), false);
    const apiGate = read("lib/founding-api-access-server.ts");
    assert.equal(apiGate.includes("/api/founding-invites"), false, "no stale bypass entries");
    const activation = read("lib/signup-account-activation.ts");
    assert.doesNotMatch(activation, /redeemFoundingInvite|inviteCode|pendingInviteCode/);
    assert.ok(activation.includes("needs_email_confirmation"), "email confirmation gate preserved");
    assert.ok(activation.includes("hasCompletedSignupLegalForAccountType"), "legal acceptance gate preserved");
    const resumeRoute = read("app/api/signup/resume-activation/route.ts");
    assert.equal(resumeRoute.includes("inviteCode"), false);
    const onboarding = read("lib/founding-onboarding.ts");
    assert.doesNotMatch(onboarding, /PODCASTER_INVITE|podcasterInviteRoleError/);
    const service = read("lib/founding-invite-service.ts");
    assert.doesNotMatch(service, /checkPodcasterInviteRole|podcasterInviteRoleError/);
}

// --- Admin: invite management controls removed; approvals kept ---
{
    const panel = read("components/founding-onboarding-admin-panel.tsx");
    for (const removed of ["Create Invite", "Active Invites", "active invites", "/api/launch/founding-invites", "revokeInvite", "createInvite"]) {
        assert.equal(panel.includes(removed), false, `admin panel no longer has "${removed}"`);
    }
    assert.ok(panel.includes("Pending Approvals"), "Podcaster/creator approvals remain");
    assert.ok(panel.includes("Grant Listener Access"));
}

console.log("invite-free-signup.test.mjs PASS");
