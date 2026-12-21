/**
 * Static responsive checks for action buttons on narrow (Android-width) viewports.
 * Run: node lib/mobile-action-ui.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relativePath) => readFileSync(path.join(root, relativePath), "utf8");

function rule(css, selectorPattern) {
    const match = css.match(new RegExp(`${selectorPattern}\\s*\\{([^}]*)\\}`));
    return match ? match[1] : "";
}

// --- Shared action buttons: touch targets, visible states, frozen chrome untouched ---
{
    const css = read("app/mdb-action-buttons.css");
    assert.match(rule(css, "\\.mdb-action-btn"), /min-height:\s*44px/);
    for (const variant of ["primary", "secondary", "danger", "ghost"]) {
        assert.match(css, new RegExp(`\\.mdb-action-btn--${variant}\\s*\\{`), `${variant} variant`);
        assert.match(css, new RegExp(`\\.mdb-action-btn--${variant}:not\\(:disabled\\):hover`), `${variant} hover`);
    }
    assert.match(css, /\.mdb-action-btn:focus-visible\s*\{[^}]*outline:/);
    assert.match(rule(css, "\\.mdb-action-btn\\[aria-disabled=\"true\"\\]"), /cursor:\s*not-allowed/);
    const selectors = css.replace(/\/\*[\s\S]*?\*\//g, "").match(/[^{}]+(?=\{)/g).join(" ");
    for (const frozen of ["sidebar", "topbar", "search", "language", "view-toggle", "hero", "player", "home-discovery-grid"]) {
        assert.doesNotMatch(selectors, new RegExp(frozen, "i"), `action button styles must not target frozen chrome (${frozen})`);
    }
    assert.match(read("app/layout.tsx"), /import "\.\/mdb-action-buttons\.css";/);
}

// --- Signup and login buttons meet the touch target and expose every state ---
{
    const page = read("app/page.tsx");
    const authBlocks = page.match(/\.auth-form button,\s*\.auth-switch\s*\{[^}]*\}/g) || [];
    assert.equal(authBlocks.length, 2, "login and password-reset style blocks");
    for (const block of authBlocks) assert.match(block, /min-height:\s*44px/);
    for (const state of [":not\\(:disabled\\):hover", ":not\\(:disabled\\):active", ":focus-visible", ":disabled"]) {
        const matches = page.match(new RegExp(`\\.auth-form button${state},\\s*\\.auth-switch${state}`, "g")) || [];
        assert.equal(matches.length, 2, `auth buttons define ${state} in both blocks`);
    }
    assert.match(page, /\.auth-account-type-option:focus-within\s*\{[^}]*outline:/);
}

// --- Artist Studio storefront actions wrap instead of overflowing on mobile ---
{
    const page = read("app/page.tsx");
    const panel = rule(page, "\\.storefront-customization-panel,\\s*\\.storefront-customization-panel \\.storefront-preview-card");
    assert.match(panel, /max-width:\s*100%/);
    assert.match(panel, /overflow:\s*hidden/);
    const buttons = rule(page, "\\.storefront-customization-panel \\.storefront-actions button");
    assert.match(buttons, /min-height:\s*44px/);
    assert.match(buttons, /white-space:\s*normal/);
    assert.match(buttons, /width:\s*100%/);
    const mobileStart = page.lastIndexOf("@media (max-width: 768px)", page.indexOf(".storefront-customization-panel .storefront-actions button"));
    assert.ok(mobileStart > 0, "storefront mobile rules live inside the existing 768px block");
}

// --- Cleanup Center: distinct destructive styling, explicit protected state ---
{
    const component = read("components/test-account-cleanup-center.tsx");
    assert.match(component, /mdb-action-btn mdb-action-btn--danger/);
    assert.match(component, /data-cleanup-protected="true"/);
    assert.match(component, /selectedAccount\.blockReasons\.map/);
    assert.match(component, /Review labels never remove protection/);
}

console.log("mobile-action-ui.test.mjs PASS");
