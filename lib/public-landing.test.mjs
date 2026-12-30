/**
 * Public homepage: feature destinations, legal links, registration wiring, brand rules.
 * Run: node lib/public-landing.test.mjs
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTsJiti } from "./test-ts-jiti.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relativePath) => readFileSync(path.join(root, relativePath), "utf8");
const jiti = createTsJiti();
const landing = jiti("./public-landing.ts");
const { canAccessNavView, resolveNavCapabilities } = jiti("./role-based-navigation.ts");
const { LEGAL_POLICY_SLUGS } = jiti("./legal-policies.ts");

// --- All 11 feature cards, in order, with Mixtapes present ---
assert.deepEqual(landing.PUBLIC_LANDING_FEATURES.map((feature) => feature.title), [
    "Music Streaming",
    "Video Library",
    "Podcasts",
    "Ringtone Marketplace",
    "Ringtone Creator",
    "Downloads",
    "Playlists",
    "Recently Played",
    "Favorites",
    "Mixtapes",
    "Queue",
]);
assert.equal(landing.getPublicLandingFeature("mixtapes").view, "Mixtapes", "Mixtapes tile opens the Mixtapes destination");

// --- Every destination is an existing view a newly registered Listener may open ---
{
    const listener = resolveNavCapabilities({ primaryRole: "listener", accountRoles: ["listener"] });
    const appViews = read("app/page.tsx").match(/type View = ([^;]+);/)[1];
    for (const feature of landing.PUBLIC_LANDING_FEATURES) {
        assert.ok(appViews.includes(`"${feature.view}"`), `${feature.title} opens an existing view (${feature.view})`);
        assert.ok(canAccessNavView(feature.view, listener), `${feature.title} is reachable by a Listener`);
        assert.ok(landing.PUBLIC_LANDING_DESTINATION_VIEWS.includes(feature.view));
    }
    for (const forbidden of ["Platform Control Center", "Artist Dashboard", "Producer Dashboard", "Sales", "Podcast Studio"]) {
        assert.ok(!landing.PUBLIC_LANDING_DESTINATION_VIEWS.includes(forbidden), `${forbidden} is never a landing destination`);
    }
}

// --- Pending destination storage: allow-listed, single use, tamper resistant ---
function memoryStorage(initial = {}) {
    const data = new Map(Object.entries(initial));
    return {
        data,
        getItem: (key) => (data.has(key) ? data.get(key) : null),
        setItem: (key, value) => data.set(key, String(value)),
        removeItem: (key) => data.delete(key),
    };
}
{
    const storage = memoryStorage();
    landing.storePublicLandingDestination(storage, "queue");
    assert.equal(landing.consumePublicLandingDestination(storage).view, "Queue");
    assert.equal(landing.consumePublicLandingDestination(storage), null, "consumed once");
    landing.storePublicLandingDestination(storage, "Platform Control Center");
    assert.equal(storage.data.size, 0, "unknown feature ids are not stored");
    const tampered = memoryStorage({ [landing.PUBLIC_LANDING_DESTINATION_KEY]: "Platform Control Center" });
    assert.equal(landing.consumePublicLandingDestination(tampered), null);
    assert.equal(tampered.data.size, 0, "tampered value is cleared");
    const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
    assert.doesNotThrow(() => landing.storePublicLandingDestination(broken, "queue"));
    assert.equal(landing.consumePublicLandingDestination(broken), null);
    assert.equal(landing.consumePublicLandingDestination(null), null);
    assert.match(landing.publicLandingLoginMessage(landing.getPublicLandingFeature("mixtapes")), /Mixtapes/);
}

// --- Legal links: the seven required destinations, all served routes ---
{
    assert.deepEqual(landing.PUBLIC_LANDING_LEGAL_LINKS.map((link) => link.label), [
        "Privacy Policy",
        "Terms of Service",
        "Creator / Upload Agreement",
        "Copyright / DMCA Policy",
        "Subscription / Billing Policy",
        "Refund Policy",
        "Account Deletion",
    ]);
    for (const { href } of landing.PUBLIC_LANDING_LEGAL_LINKS) {
        if (href.startsWith("/legal/")) {
            assert.ok(LEGAL_POLICY_SLUGS.includes(href.slice("/legal/".length)), `${href} is a registered policy slug`);
            assert.ok(existsSync(path.join(root, "app/legal/[slug]/page.tsx")));
        }
        else {
            assert.ok(existsSync(path.join(root, `app${href}/page.tsx`)), `${href} has a page`);
        }
    }
}

// --- Homepage component: required copy, real assets, no placeholder links, brand colors ---
{
    const component = read("components/public-beta/mdb-public-entry.tsx");
    for (const text of [
        "LISTENERS",
        "Discover music, videos, podcasts and ringtones.",
        "SIGN UP",
        "ARTISTS, PRODUCERS &amp; PODCASTERS",
        "Upload your content and help shape MDB during beta.",
        "JOIN THE BETA",
        "Already have an account?",
        "Log In",
        "MUSIC DATA BASE",
        "What You Can Do on MDB",
    ]) {
        assert.ok(component.includes(text), `homepage shows "${text}"`);
    }
    assert.equal(landing.PUBLIC_LANDING_TAGLINE, "YOUR MUSIC • YOUR WORLD");
    assert.equal(landing.PUBLIC_LANDING_BECOME_CREATOR_LABEL, "BECOME A CREATOR");
    assert.equal(landing.PUBLIC_LANDING_SLOGAN, "STREAM • DISCOVER • CREATE • SHARE • EARN");
    assert.deepEqual([...landing.PUBLIC_LANDING_ACTIVITIES], [
        "Stream Music", "Watch Videos", "Listen to Podcasts", "Get Ringtones", "Create Ringtones", "Upload Content", "Build Playlists",
    ]);
    assert.doesNotMatch(component, /COMING SOON|GET NOTIFIED/);
    assert.doesNotMatch(component, /href="#"|href=""|javascript:/);
    assert.match(component, /from "next\/image"/);
    assert.match(component, /const BRAND_LOGO = "\/music-data-base-logo\.png"/);
    assert.ok(existsSync(path.join(root, "public/music-data-base-logo.png")));
    assert.match(component, /aria-expanded=\{menuOpen\}/, "hamburger exposes its state");
    assert.match(component, /data-landing-feature=\{feature\.id\}/);
    assert.match(component, /onClick=\{\(\) => onFeature\(feature\.id\)\}/, "every feature card navigates");

    // Reference composition: hamburger + logo + outlined Log In; MDB Universe hero art; tiles before signup panels.
    assert.doesNotMatch(component, /mdb-landing-desktop-nav/, "no desktop text nav; the gold hamburger opens sections at every width");
    assert.match(component, /mdb-landing-btn--outline mdb-landing-header-login/, "header Log In is gold outlined");
    assert.match(component, /mdb-universe-hero\.gif/, "owner MDB Universe animated hero");
    assert.match(component, /<MdbUniverseHeroArt \/>/, "universe artwork replaces headphones graphic");
    assert.doesNotMatch(component, /HeroHeadphones|mdb-landing-headphones/, "SVG headphones removed");
    assert.ok(existsSync(path.join(root, "public/images/mdb-universe-hero.gif")));
    assert.ok(existsSync(path.join(root, "public/images/mdb-universe-hero.webp")));
    assert.match(component, /className="mdb-landing-waveform"/);
    assert.match(component, /aria-label="Start listening on MDB"/, "central play control");
    const heroIdx = component.indexOf('className="mdb-landing-hero"');
    const featuresIdx = component.indexOf('id="mdb-landing-features"');
    const joinIdx = component.indexOf('id="mdb-landing-join"');
    const activitiesIdx = component.indexOf('id="mdb-landing-activities"');
    const legalIdx = component.indexOf('id="mdb-landing-legal"');
    assert.ok(heroIdx > 0 && heroIdx < featuresIdx && featuresIdx < joinIdx && joinIdx < activitiesIdx && activitiesIdx < legalIdx,
        "order: hero, feature tiles, signup panels, What You Can Do, legal");
    const menu = component.slice(component.indexOf('className={`mdb-landing-menu'), component.indexOf("</nav>", component.indexOf('className={`mdb-landing-menu')));
    assert.match(menu, /data-landing-creator-cta="menu"[\s\S]*onClick=\{creatorSignup\}/, "menu lists Become a Creator first");
    assert.match(menu, /onClick=\{listenerSignup\}/, "menu reaches Listener signup");
    assert.match(menu, /onClick=\{creatorSignup\}/, "menu reaches creator signup");
    assert.match(menu, /onClick=\{login\}/, "menu reaches Log In");
    assert.match(component, /data-landing-creator-cta="header"[\s\S]*onClick=\{creatorSignup\}/, "header Become a Creator uses creator registration");
    assert.match(component, /data-landing-creator-cta="hero"[\s\S]*onClick=\{creatorSignup\}/, "hero Become a Creator uses creator registration");
    assert.match(component, /PUBLIC_LANDING_BECOME_CREATOR_LABEL/, "CTA label is centralized");

    const css = read("components/public-beta/mdb-public-entry.css");
    assert.doesNotMatch(css, /#(?:e10600|ff0000|d00000|c8102e|dc0000|ff1801)\b/i, "no racing red");
    assert.match(
        css,
        /linear-gradient\(90deg, rgba\(3, 8, 5, 0\.92\), rgba\(3, 8, 5, 0\.55\)\),\s*url\("\/images\/mdb-entry-background\.jpg"\);/,
        "owner's entry background image layer is preserved",
    );
    assert.ok(existsSync(path.join(root, "public/images/mdb-entry-background.jpg")), "entry background asset exists");
    assert.doesNotMatch(css, /images\.unsplash\.com/, "no remote stock photos");
    assert.match(css, /overflow-x:\s*hidden/);
    const joinBase = css.match(/\.mdb-landing-join\s*\{([^}]*)\}/)[1];
    assert.doesNotMatch(joinBase, /grid-template-columns/, "registration panels stack on small screens");
    assert.match(css, /@media \(min-width: 640px\)[\s\S]*\.mdb-landing-join\s*\{\s*grid-template-columns:\s*1fr 1fr;/);
    assert.match(css.match(/\.mdb-landing-btn\s*\{([^}]*)\}/)[1], /min-height:\s*44px/);
    assert.match(css, /\.mdb-landing-header-creator[\s\S]*min-height:\s*44px/);
    assert.match(css, /\.mdb-landing-hero-creator[\s\S]*min-height:\s*52px/);
    assert.match(css.match(/\.mdb-landing-menu-toggle\s*\{([^}]*)\}/)[1], /width:\s*44px/);
    assert.doesNotMatch(css, /\.mdb-landing-menu-toggle,\s*\.mdb-landing-menu\s*\{\s*display:\s*none/, "hamburger is not hidden on desktop");
    assert.match(css.match(/\.mdb-landing-btn--outline\s*\{([^}]*)\}/)[1], /border:\s*1\.5px solid var\(--landing-gold\)/);
    const desktopGrid = css.match(/@media \(min-width: 1024px\)\s*\{([\s\S]*?)\n\}/)[1];
    assert.match(desktopGrid, /grid-template-columns:\s*repeat\(30, minmax\(0, 1fr\)\)/, "30-track desktop grid");
    assert.match(desktopGrid, /li\s*\{\s*grid-column:\s*span 5;/, "second row: six tiles");
    assert.match(desktopGrid, /li:nth-child\(-n \+ 5\)\s*\{\s*grid-column:\s*span 6;/, "first row: five tiles");
    const phone = css.match(/@media \(max-width: 639px\)\s*\{([\s\S]*?)\n\}/)[1];
    assert.match(phone, /li:last-child:nth-child\(odd\)\s*\{\s*grid-column:\s*1 \/ -1;/, "phones: eleventh tile spans the two-column row");
    assert.match(css.match(/\.mdb-landing-feature\s*\{([^}]*)\}/)[1], /min-height:\s*96px/, "tiles are well above 44px");
    assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ""), /(^|[\s,}])\.(sidebar|topbar|global-player|home-discovery-grid)\b/m, "no app chrome selectors");
    assert.match(css, /\.mdb-landing-universe-hero\b/, "universe hero sizing scoped to landing");
    assert.doesNotMatch(css, /\.mdb-landing-headphones\b/, "headphone SVG styles removed");
}

// --- page.tsx wiring: existing auth flow, Listener vs creator, never admin, role-checked arrival ---
{
    const page = read("app/page.tsx");
    const hubStart = page.indexOf("<MdbPublicEntryHub");
    const hub = page.slice(hubStart, page.indexOf("/></div>);", hubStart));
    const listener = hub.slice(hub.indexOf("onListenerSignup"), hub.indexOf("onCreatorSignup"));
    const creator = hub.slice(hub.indexOf("onCreatorSignup"), hub.indexOf("onLogin"));
    const feature = hub.slice(hub.indexOf("onFeature"));
    assert.match(listener, /setAuthMode\("signup"\)/);
    assert.match(listener, /setAuthAccountType\("listener"\)/);
    assert.match(listener, /setAuthSignupAudience\("listener"\)/);
    assert.match(creator, /setAuthMode\("signup"\)/);
    assert.match(creator, /setAuthSignupAudience\("creator"\)/, "JOIN THE BETA opens creator registration");
    assert.match(creator, /setAuthAccountType\("listener"\)/, "creator registration opens with no creator type preselected");
    assert.doesNotMatch(hub, /admin/i, "homepage never selects an admin account type");
    assert.match(feature, /storePublicLandingDestination\(window\.sessionStorage, feature\.id\)/);
    assert.match(feature, /setAuthMode\("login"\)/);
    assert.match(page, /const destination = consumePublicLandingDestination\(window\.sessionStorage\);[\s\S]{0,80}handleNav\(destination\.view\)/, "arrival goes through role-checked handleNav");
    assert.match(page, /loginRenderPhase !== "app-shell" \|\| !desktopNavAccess\.authorizationReady/, "only after sign-in and role resolution");
    assert.doesNotMatch(page, /MdbPublicEntryNotify|publicEntryView === "notify"|Back to Coming Soon/);
}

console.log("public-landing.test.mjs PASS");
