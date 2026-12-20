/**
 * Static verifier: founding access gate (no invite redeem; email confirmation and approvals only).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const results = [];

function record(name, ok, detail = "") {
    results.push({ name, ok, detail });
    console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

function read(relativePath) {
    return readFileSync(path.join(root, relativePath), "utf8");
}

const gate = read("components/founding-member-gate.tsx");
const page = read("app/page.tsx");
const service = read("lib/founding-invite-service.ts");
record(
    "page waits for founding access before gate UI",
    /foundingAccessReady/.test(page)
        && /foundingAccessUnresolved/.test(page)
        && /!foundingAccessReady \|\| \(foundingAccessLoading && !foundingAccess\)/.test(page)
        && !/accessBlocked = foundingAccessLoading \|\| !foundingAccess\?\.canAccessApp/.test(page),
);
record(
    "unresolved founding access uses splash not invite/rejection titles",
    /foundingAccessUnresolved/.test(page)
        && /if \(foundingAccessUnresolved\) \{\s*return \(<main className="auth-page"[^>]*>[\s\S]*?auth\.openingLibrary/.test(page)
        && /if \(!foundingAccess\?\.canAccessApp\)/.test(page),
);
record(
    "approved app shell waits for profile roles after founding access",
    /if \(!foundingAccess\?\.canAccessApp\)/.test(page)
        && /if \(!accountRolesReady\) \{\s*return \(<main className="auth-page"[^>]*>[\s\S]*?auth\.openingLibrary/.test(page),
);
record(
    "login hold does not wait for app shell so login and zml-app cannot paint together",
    /classifiedAppMember = Boolean\(/.test(page)
        && /opening-library-post-login/.test(page)
        &&     /loginSurfacePaintReleased/.test(page)
        && /authDestinationLatched/.test(page)
        && !/canAccessApp === true\s*&& accountRolesReady\s*&& desktopShellCanRender/.test(page),
);

record(
    "gate has no invite redeem form (invites no longer required)",
    !/founding-gate-invite-code|founding-gate-redeem|onRedeemInvite|auth\.redeemInvite/.test(gate)
        && !/handleGateRedeemInvite|\/api\/founding-invites\//.test(page),
);
record(
    "gate sign-out control is 44px high",
    /\.founding-gate-signout\s*\{[\s\S]*?min-height:\s*44px/.test(gate)
        && /founding-gate-signout/.test(gate),
);
record(
    "gate layout is compact and centered",
    /width:\s*min\(460px,\s*100%\)/.test(gate)
        && /max-width:\s*460px/.test(gate)
        && /place-items:\s*center/.test(gate)
        && /founding-gate-description[\s\S]*?margin:\s*8px 0 0/.test(gate)
        && /founding-gate-meta[\s\S]*?margin:\s*8px 0 0/.test(gate)
        && /founding-gate-signout[\s\S]*?margin:\s*16px 0 0/.test(gate)
        && /\.founding-gate-panel\s*\{[\s\S]*?padding:\s*16px/.test(gate),
);
record(
    "blocked gate explains email confirmation instead of asking for an invite",
    /ACCOUNT_ACCESS_BLOCKED_MESSAGE/.test(gate)
        && /Confirm your email/.test(gate)
        && !/invite/i.test(gate.replace(/founding/gi, "")),
);
record(
    "admin pending list uses founding_members pending status",
    /listFoundingMembersForAdmin/.test(read("app/api/launch/founding-members/route.ts"))
        && /approval_status === "pending"/.test(read("components/founding-onboarding-admin-panel.tsx"))
        && /Approve/.test(read("components/founding-onboarding-admin-panel.tsx"))
        && /Reject/.test(read("components/founding-onboarding-admin-panel.tsx")),
);
record(
    "atomic redeem RPC migration present",
    /redeem_founding_invite_atomic/.test(read("supabase/migrations/202607170005_founding_pending_approval_atomicity.sql"))
        && /repair_orphaned_founding_redemptions/.test(read("supabase/migrations/202607170005_founding_pending_approval_atomicity.sql")),
);
record(
    "service distinguishes invalid/expired/revoked/used",
    /Invite code is invalid\./.test(service)
        && /Invite code has expired\./.test(service)
        && /Invite code has been revoked\./.test(service)
        && /Invite code has already been used\./.test(service)
        && /normalizeInviteCode/.test(service),
);
const fails = results.filter((item) => !item.ok);
console.log(`\nFOUNDING_INVITE_GATE_FAILS=${fails.length}`);
process.exit(fails.length ? 1 : 0);
