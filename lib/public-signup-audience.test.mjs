/**
 * Listener SIGN UP vs creator JOIN THE BETA: separate forms on the same Supabase signup flow.
 * Run: node lib/public-signup-audience.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTsJiti } from "./test-ts-jiti.mjs";
import { getSignupRequiredPolicyTypes } from "./legal-signup-validation.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relativePath) => readFileSync(path.join(root, relativePath), "utf8");
const jiti = createTsJiti();
const audience = jiti("./public-signup-audience.ts");
const { SIGNUP_ACCOUNT_TYPES } = jiti("./signup-account-type.ts");
const { isSelfServeCreatorSignupType } = jiti("./creator-self-signup.ts");

// --- Creator registration offers exactly the four creator account types ---
assert.deepEqual([...audience.CREATOR_SIGNUP_ACCOUNT_TYPES], ["artist", "producer", "artist_producer", "podcaster"]);
for (const type of audience.CREATOR_SIGNUP_ACCOUNT_TYPES) {
    assert.ok(SIGNUP_ACCOUNT_TYPES.includes(type), `${type} is an existing signup account type`);
    assert.ok(audience.CREATOR_SIGNUP_TYPE_DETAILS[type].label.length > 0);
    assert.ok(getSignupRequiredPolicyTypes(type).includes("creator_upload"), `${type} must accept the Creator / Upload Agreement`);
}
assert.equal(audience.DEFAULT_CREATOR_SIGNUP_ACCOUNT_TYPE, "artist");
assert.ok(!getSignupRequiredPolicyTypes("listener").includes("creator_upload"), "Listener signup stays simple");

// --- Each form can only submit its own account types ---
for (const selected of ["listener", "artist", "producer", "artist_producer", "podcaster", "admin", "", undefined]) {
    assert.equal(audience.resolveAudienceSignupAccountType("listener", selected), "listener", `listener form always submits listener (${selected})`);
}
assert.equal(audience.resolveAudienceSignupAccountType("creator", "artist"), "artist");
assert.equal(audience.resolveAudienceSignupAccountType("creator", "artist-producer"), "artist_producer");
assert.equal(audience.resolveAudienceSignupAccountType("creator", "podcaster"), "podcaster");
for (const rejected of ["listener", "admin", "platform_admin", "founding_artist", "", null, undefined]) {
    assert.equal(audience.resolveAudienceSignupAccountType("creator", rejected), null, `creator form rejects ${rejected}`);
}
assert.equal(audience.signupAudienceForAccountType("producer"), "creator");
assert.equal(audience.signupAudienceForAccountType("listener"), "listener");

// --- Copy matches the real approval rules: artists/producers self-serve, podcasters need approval ---
assert.ok(!isSelfServeCreatorSignupType("podcaster"));
assert.match(audience.CREATOR_SIGNUP_TYPE_DETAILS.podcaster.description, /admin approves/);
assert.match(audience.CREATOR_SIGNUP_STEPS.join(" "), /Confirm your email/);
assert.match(audience.CREATOR_SIGNUP_STEPS.join(" "), /Podcasters can publish after admin approval/);
assert.match(audience.CREATOR_SIGNUP_SUBTITLE, /paid sales and payouts stay off/);

// --- page.tsx wiring ---
{
    const page = read("app/page.tsx");
    assert.match(page, /const \[authSignupAudience, setAuthSignupAudience\] = useState<SignupAudience>\("listener"\);/);
    assert.match(page, /authSignupAudience === "creator" \? \(<CreatorSignupIntro\/>\)/, "creator signup has its own registration heading");
    assert.match(page, /data-signup-audience=\{authMode === "signup" && authCredentialView !== "forgot" \? authSignupAudience : undefined\}/);
    assert.match(page, /\{authMode === "signup" && authSignupAudience === "creator" && \(\s*<fieldset className="auth-account-type" data-signup-account-type="true">/, "type picker only on creator registration");
    assert.match(page, /CREATOR_SIGNUP_ACCOUNT_TYPES\.map\(\(type\) =>/);
    assert.doesNotMatch(page, /(?<!CREATOR_)SIGNUP_ACCOUNT_TYPES\.map/, "Listener is no longer offered inside creator registration");
    assert.match(page, /const audienceAccountType = resolveAudienceSignupAccountType\(authSignupAudience, authAccountType\);/, "submit enforces the form's account types");
    assert.match(page, /if \(authMode === "signup" && !audienceAccountType\) \{/);
    assert.match(page, /requestedAccountType: signupAccountType/, "same Supabase signUp metadata path");
    assert.match(page, /await supabase\.auth\.signUp\(/, "existing Supabase authentication");
    assert.match(page, /await resumeSignupAccountActivationClient\(/, "existing activation step");
    assert.match(page, /Podcast publishing opens after admin approval\./, "podcaster confirmation message kept");
    assert.match(page, /data-signup-audience-switch=/, "each form links to the other");
    assert.match(page, /accountType=\{resolveAudienceSignupAccountType\(authSignupAudience, authAccountType\) \|\| authAccountType\}/, "legal checkboxes follow the submitted type");
}

// --- Creator page styling is scoped to the signup audience ---
{
    const css = read("components/public-beta/mdb-creator-signup.css");
    const selectors = css.replace(/\/\*[\s\S]*?\*\//g, "").match(/^[^{}@]+(?=\{)/gm).map((selector) => selector.trim()).filter(Boolean);
    for (const selector of selectors) {
        assert.ok(/data-signup-audience|^\.mdb-(creator|signup)-/.test(selector.replace(/^main/, "")) || /^(from|to|\d+%)/.test(selector), `scoped selector: ${selector}`);
    }
    assert.match(css, /\.auth-page\[data-signup-audience="creator"\] \.auth-account-type-option \{[^}]*min-height:\s*64px/);
    assert.match(css, /\.mdb-signup-audience-switch \{[^}]*min-height:\s*44px/);
    assert.match(read("components/public-beta/creator-signup-intro.tsx"), /import "\.\/mdb-creator-signup\.css";/);
}

console.log("public-signup-audience.test.mjs PASS");
