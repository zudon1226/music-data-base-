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

// --- Creator registration offers artist/producer/podcaster plus DJ / sound system ---
assert.deepEqual([...audience.CREATOR_SIGNUP_ACCOUNT_TYPES], [
    "artist",
    "producer",
    "artist_producer",
    "podcaster",
    "dj",
    "sound_system",
]);
for (const type of audience.CREATOR_SIGNUP_ACCOUNT_TYPES) {
    assert.ok(SIGNUP_ACCOUNT_TYPES.includes(type), `${type} is an existing signup account type`);
    assert.ok(audience.CREATOR_SIGNUP_TYPE_DETAILS[type].label.length > 0);
    assert.ok(getSignupRequiredPolicyTypes(type).includes("creator_upload"), `${type} must accept the Creator / Upload Agreement`);
}
assert.equal(audience.DEFAULT_CREATOR_SIGNUP_ACCOUNT_TYPE, undefined, "no creator type is preselected");
assert.ok(!getSignupRequiredPolicyTypes("listener").includes("creator_upload"), "Listener signup stays simple");

// --- Each form can only submit its own account types ---
for (const selected of ["listener", "artist", "producer", "artist_producer", "podcaster", "admin", "", undefined]) {
    assert.equal(audience.resolveAudienceSignupAccountType("listener", selected), "listener", `listener form always submits listener (${selected})`);
}
assert.equal(audience.resolveAudienceSignupAccountType("creator", "artist"), "artist");
assert.equal(audience.resolveAudienceSignupAccountType("creator", "artist-producer"), "artist_producer");
assert.equal(audience.resolveAudienceSignupAccountType("creator", "podcaster"), "podcaster");
assert.equal(audience.resolveAudienceSignupAccountType("creator", "dj"), "dj");
assert.equal(audience.resolveAudienceSignupAccountType("creator", "sound_system"), "sound_system");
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

// --- Creator form validation runs before anything is submitted ---
{
    const valid = { accountType: "artist", name: "DJ Test", email: "creator@example.com", password: "secret1", acceptTerms: true, acceptPrivacy: true, acceptCreatorUpload: true };
    for (const type of audience.CREATOR_SIGNUP_ACCOUNT_TYPES) {
        assert.equal(audience.validateCreatorSignupForm({ ...valid, accountType: type }), null, `${type} can submit`);
    }
    const field = (patch) => audience.validateCreatorSignupForm({ ...valid, ...patch })?.field;
    assert.equal(field({ accountType: "listener" }), "accountType", "no creator type chosen");
    assert.equal(field({ accountType: "admin" }), "accountType");
    assert.equal(field({ name: "   " }), "name");
    assert.equal(field({ email: "" }), "email");
    assert.equal(field({ email: "not-an-email" }), "email");
    assert.equal(field({ password: "12345" }), "password");
    assert.equal(field({ acceptTerms: false }), "legal");
    assert.equal(field({ acceptPrivacy: false }), "legal");
    assert.equal(field({ acceptCreatorUpload: false }), "legal");
    assert.equal(field({ accountType: "", name: "", email: "" }), "accountType", "errors follow on-screen order");
    assert.equal(audience.creatorSignupFieldSelector("name"), '[name="name"]');
    assert.equal(audience.creatorSignupFieldSelector("accountType"), '[name="accountType"]');
    assert.match(audience.creatorSignupFieldSelector("legal"), /auth-legal-acceptance input\[type="checkbox"\]:not\(:checked\)/);
    assert.equal(audience.CREATOR_SIGNUP_SUBMIT_LABEL, "Create creator account");
    assert.equal(audience.CREATOR_SIGNUP_BUSY_LABEL, "Creating account...");
}

// --- page.tsx wiring ---
{
    const page = read("app/page.tsx");
    assert.match(page, /const \[authSignupAudience, setAuthSignupAudience\] = useState<SignupAudience>\("listener"\);/);
    assert.match(page, /const creatorSignupView = authMode === "signup" && authCredentialView !== "forgot" && authSignupAudience === "creator";/);
    assert.match(page, /\{creatorSignupView \? \(<CreatorSignupIntro\/>\)/, "creator signup has its own registration heading");
    assert.match(page, /data-signup-audience=\{authMode === "signup" && authCredentialView !== "forgot" \? authSignupAudience : undefined\}/);
    assert.match(page, /\{authMode === "signup" && authSignupAudience === "creator" && \(\s*<fieldset className="auth-account-type" data-signup-account-type="true"[^>]*>/, "type picker only on creator registration");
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

    // Creator type choices come straight after the short heading, with nothing preselected.
    const form = page.slice(page.indexOf("const creatorSignupView ="), page.indexOf("data-signup-audience-switch="));
    const intro = form.indexOf("<CreatorSignupIntro/>");
    const fieldset = form.indexOf('<fieldset className="auth-account-type"');
    const nameField = form.indexOf('t("auth.name")');
    const steps = form.indexOf("<CreatorSignupSteps/>");
    assert.ok(intro > 0 && fieldset > intro && nameField > fieldset, "creator types render before the Name field");
    assert.ok(steps > form.indexOf("</form>)}"), "onboarding steps render below the form");
    assert.match(form, /\{!creatorSignupView && <LanguageSelector/, "language selector does not sit between the heading and the choices");
    assert.match(form, /name="accountType"[\s\S]{0,120}required/, "a creator type must be chosen");
    assert.match(form, /role="radiogroup" aria-label=\{CREATOR_SIGNUP_TYPE_LEGEND\} aria-required="true"/);
    assert.doesNotMatch(page, /setAuthAccountType\("artist"\)|DEFAULT_CREATOR_SIGNUP_ACCOUNT_TYPE/, "Artist is never preselected");
    const hub = page.slice(page.indexOf("onCreatorSignup={"), page.indexOf("onLogin={"));
    assert.match(hub, /setAuthAccountType\("listener"\)/, "JOIN THE BETA opens with no creator type chosen");
    // The form only goes busy after validation passes, and every busy exit resets it.
    const handler = page.slice(page.indexOf("async function handleAuthSubmit("), page.indexOf("async function logout()"));
    const validation = handler.indexOf("validateCreatorSignupForm({");
    const credentialCheck = handler.indexOf('setAuthMessage("Enter your email and password.");');
    const busyOn = handler.indexOf("setAuthBusy(true);");
    const tryStart = handler.indexOf("try {");
    assert.ok(validation > 0 && credentialCheck > validation && busyOn > credentialCheck, "validation and credential checks run before the form goes busy");
    assert.ok(tryStart > busyOn && handler.slice(busyOn, tryStart).split("\n").length <= 3, "busy state is set right before the try/finally that clears it");
    assert.match(handler.slice(handler.lastIndexOf("finally {")), /authSubmitInFlightRef\.current = false;\s*setAuthBusy\(false\);/);
    assert.match(handler, /form\.querySelector<HTMLElement>\(creatorSignupFieldSelector\(invalid\.field\)\)\?\.focus\(\);/, "focus moves to the first invalid field");
    assert.match(form, /noValidate=\{creatorSignupView\}/, "creator form shows its own validation messages");
    const legal = form.indexOf("<SignupLegalAcceptance");
    const submit = form.indexOf('className="mdb-creator-submit"');
    const message = form.indexOf("data-creator-signup-message");
    assert.ok(legal > 0 && submit > legal && message > submit && message < form.indexOf("</form>)}"), "submit button sits directly below the legal checkboxes, message below it");
    assert.match(form, /\{authBusy \? CREATOR_SIGNUP_BUSY_LABEL : CREATOR_SIGNUP_SUBMIT_LABEL\}/);
    assert.ok(form.indexOf("data-signup-audience-switch=") < 0 && page.indexOf("data-signup-audience-switch=") > page.indexOf("</form>)}", page.indexOf("const creatorSignupView =")), "Listener link stays outside the form");
    const introSource = read("components/public-beta/creator-signup-intro.tsx");
    assert.doesNotMatch(introSource.slice(0, introSource.indexOf("export function CreatorSignupSteps")), /CREATOR_SIGNUP_STEPS\.map/, "heading block stays short");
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
    assert.match(css, /\.auth-account-type-option\.is-selected \{[^}]*border-color:\s*#ffd95a/, "selected card is clearly highlighted");
    assert.match(css, /\.auth-account-type-option\.is-selected::after \{[^}]*content:/, "selected card shows a check badge");
    assert.match(css, /button\.mdb-creator-submit \{[^}]*width:\s*100%[^}]*min-height:\s*52px/, "full-width submit with a large touch target");
    assert.match(css, /button\.mdb-creator-submit:disabled \{[^}]*filter:\s*none/, "busy button stays gold instead of greying out");
    assert.match(css, /button\.mdb-creator-submit:focus-visible \{[^}]*outline:\s*3px solid #39ff88/, "visible keyboard focus");
    assert.match(css, /\.auth-account-type-grid \{[^}]*repeat\(2, minmax\(0, 1fr\)\)/, "four equal cards on wider screens");
    assert.match(css, /@media \(max-width: 480px\) \{[\s\S]*\.auth-account-type-grid \{[^}]*grid-template-columns:\s*1fr/, "single column on phones");
    assert.match(read("components/public-beta/creator-signup-intro.tsx"), /import "\.\/mdb-creator-signup\.css";/);
}

console.log("public-signup-audience.test.mjs PASS");
