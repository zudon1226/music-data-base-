/**
 * Home "Mixtapes" shelf: built from the existing public.mixtapes data model.
 * Run: node lib/home-mixtape-discovery.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTsJiti } from "./test-ts-jiti.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const {
    HOME_MIXTAPE_COLUMNS,
    HOME_MIXTAPE_EMPTY_MESSAGE,
    HOME_MIXTAPE_ERROR_MESSAGE,
    HOME_MIXTAPE_LIMIT,
    buildHomeMixtapeShelf,
    homeMixtapeCoverUrl,
    loadHomeMixtapeShelf,
} = createTsJiti()("./home-mixtape-discovery.ts");
const navigation = createTsJiti()("./desktop-app-navigation.ts");
const { resolveNavCapabilities, LISTENER_NAV_VIEWS } = createTsJiti()("./role-based-navigation.ts");

const M1 = "11111111-1111-4111-8111-111111111111";
const M2 = "22222222-2222-4222-8222-222222222222";
const M3 = "33333333-3333-4333-8333-333333333333";
const CAT = "44444444-4444-4444-8444-444444444444";

function mixtapeRow(id, overrides = {}) {
    return {
        id,
        user_id: "u1",
        title: `Mix ${id.slice(0, 2)}`,
        category_id: CAT,
        genre: "Hip-Hop",
        status: "published",
        moderation_state: "clear",
        is_featured: false,
        published_at: "2026-12-01T00:00:00Z",
        created_at: "2026-11-01T00:00:00Z",
        ...overrides,
    };
}

// --- Mixtapes is a permanent signed-in destination (sidebar + mobile nav) for every role ---
{
    assert.ok(LISTENER_NAV_VIEWS.includes("Mixtapes"));
    const contexts = {
        listener: resolveNavCapabilities({ primaryRole: "listener", accountRoles: ["listener"] }),
        artist: resolveNavCapabilities({ primaryRole: "artist", accountRoles: ["artist"] }),
        producer: resolveNavCapabilities({ primaryRole: "producer", accountRoles: ["producer"] }),
        podcaster: resolveNavCapabilities({ primaryRole: "podcaster", accountRoles: ["podcaster"] }),
    };
    for (const [role, capabilities] of Object.entries(contexts)) {
        const access = { accountUserId: "u1", authSession: null, isAuthenticated: true, isPlatformOwner: false, capabilities, authorizationReady: true };
        const desktop = navigation.listVisibleDesktopNavItems(access).map((item) => item.view);
        const mobile = navigation.listVisibleMobileNavItems(access).map((item) => item.view);
        assert.ok(desktop.includes("Mixtapes"), `${role} sidebar shows Mixtapes`);
        assert.ok(mobile.indexOf("Mixtapes") >= 0 && mobile.indexOf("Mixtapes") <= 3, `${role} mobile nav shows Mixtapes among the first items`);
        assert.deepEqual(navigation.evaluateDesktopNavAccess("Mixtapes", access), { allowed: true });
    }
    assert.ok(navigation.isFixedLabelNavView("Mixtapes"), "label renders as Mixtapes in every locale");
    const sidebar = readFileSync(path.join(root, "components/desktop-app-sidebar-nav.tsx"), "utf8");
    const mobileNav = readFileSync(path.join(root, "components/mobile-app-horizontal-nav.tsx"), "utf8");
    assert.match(sidebar, /Mixtapes: <Disc3 size=\{17\}\/>/);
    assert.match(mobileNav, /Mixtapes: <Disc3 size=\{16\} aria-hidden="true" \/>/);
    assert.match(readFileSync(path.join(root, "lib/i18n/page-copy.ts"), "utf8"), /if \(view === "Mixtapes"\) return "Mixtapes";/);
}

// --- Only published + clear mixtapes, featured first, then newest; track counts from published tracks ---
{
    const shelf = buildHomeMixtapeShelf({
        mixtapeRows: [
            mixtapeRow(M1, { published_at: "2026-12-01T00:00:00Z" }),
            mixtapeRow(M2, { published_at: "2026-12-10T00:00:00Z" }),
            mixtapeRow(M3, { is_featured: true, published_at: "2026-10-01T00:00:00Z" }),
            mixtapeRow("55555555-5555-4555-8555-555555555555", { status: "draft" }),
            mixtapeRow("66666666-6666-4666-8666-666666666666", { moderation_state: "removed" }),
            mixtapeRow(M1),
        ],
        trackRows: [
            { id: "t1", mixtape_id: M1, status: "published", moderation_state: "clear" },
            { id: "t2", mixtape_id: M1, status: "published", moderation_state: "clear" },
            { id: "t3", mixtape_id: M1, status: "draft", moderation_state: "clear" },
            { id: "t4", mixtape_id: M2, status: "published", moderation_state: "takedown_pending" },
        ],
        categoryRows: [{ id: CAT, slug: "street", label: "Street", sort_order: 1, is_active: true }],
    });
    assert.deepEqual(shelf.map((mixtape) => mixtape.id), [M3, M2, M1]);
    assert.equal(shelf.find((mixtape) => mixtape.id === M1).trackCount, 2);
    assert.equal(shelf.find((mixtape) => mixtape.id === M2).trackCount, 0);
    assert.equal(shelf[0].categoryLabel, "Street");
    const many = Array.from({ length: 20 }, (_, index) => mixtapeRow(`${String(index).padStart(8, "0")}-0000-4000-8000-000000000000`));
    assert.equal(buildHomeMixtapeShelf({ mixtapeRows: many }).length, HOME_MIXTAPE_LIMIT);
    assert.deepEqual(buildHomeMixtapeShelf({ mixtapeRows: [] }), []);
}

// --- Covers: only absolute https URLs; private storage paths are never used as image sources ---
assert.equal(homeMixtapeCoverUrl({ coverImageUrl: "https://cdn.example.test/c.jpg" }), "https://cdn.example.test/c.jpg");
assert.equal(homeMixtapeCoverUrl({ coverImageUrl: "user-id/covers/c.jpg" }), "");
assert.equal(homeMixtapeCoverUrl({ coverImageUrl: "javascript:alert(1)" }), "");

// --- Loader: queries published + clear rows only, read-only, and degrades gracefully ---
function fakeClient(tables, { failMixtapes = false, throwOnFrom = false } = {}) {
    const calls = [];
    return {
        calls,
        from(table) {
            if (throwOnFrom) throw new Error("network");
            const call = { table, ops: [] };
            calls.push(call);
            const builder = {
                select(columns) { call.ops.push(["select", columns]); return builder; },
                eq(column, value) { call.ops.push(["eq", column, value]); return builder; },
                in(column, values) { call.ops.push(["in", column, values]); return builder; },
                order(column, options) { call.ops.push(["order", column, options]); return builder; },
                limit(count) { call.ops.push(["limit", count]); return builder; },
                then(resolve, reject) {
                    const result = failMixtapes && table === "mixtapes"
                        ? { data: null, error: { message: "denied" } }
                        : { data: tables[table] || [], error: null };
                    return Promise.resolve(result).then(resolve, reject);
                },
            };
            for (const method of ["insert", "update", "upsert", "delete", "rpc"]) {
                builder[method] = () => { throw new Error(`write attempted: ${method}`); };
            }
            return builder;
        },
    };
}
{
    const client = fakeClient({
        mixtapes: [mixtapeRow(M1)],
        mixtape_tracks: [{ id: "t1", mixtape_id: M1, status: "published", moderation_state: "clear" }],
        mixtape_categories: [{ id: CAT, slug: "street", label: "Street", is_active: true }],
    });
    const result = await loadHomeMixtapeShelf(client);
    assert.equal(result.error, "");
    assert.equal(result.mixtapes.length, 1);
    const mixtapeCall = client.calls.find((call) => call.table === "mixtapes");
    assert.deepEqual(mixtapeCall.ops[0], ["select", HOME_MIXTAPE_COLUMNS]);
    assert.ok(mixtapeCall.ops.some((op) => op[0] === "eq" && op[1] === "status" && op[2] === "published"));
    assert.ok(mixtapeCall.ops.some((op) => op[0] === "eq" && op[1] === "moderation_state" && op[2] === "clear"));
    assert.doesNotMatch(HOME_MIXTAPE_COLUMNS, /storage_path|media_url/, "no private storage paths are requested");
}
{
    const empty = await loadHomeMixtapeShelf(fakeClient({ mixtapes: [] }));
    assert.deepEqual(empty, { mixtapes: [], error: "" });
    const denied = await loadHomeMixtapeShelf(fakeClient({}, { failMixtapes: true }));
    assert.deepEqual(denied, { mixtapes: [], error: HOME_MIXTAPE_ERROR_MESSAGE });
    const thrown = await loadHomeMixtapeShelf(fakeClient({}, { throwOnFrom: true }));
    assert.deepEqual(thrown, { mixtapes: [], error: HOME_MIXTAPE_ERROR_MESSAGE });
    assert.ok(HOME_MIXTAPE_EMPTY_MESSAGE.length > 0);
}

// --- Homepage composition ---
{
    const page = readFileSync(path.join(root, "app/page.tsx"), "utf8");
    const renderStart = page.indexOf('const renderMixtapeDiscovery = (placement: "home" | "page") =>');
    assert.ok(renderStart > 0, "one shared Mixtape section for Home and the Mixtapes destination");
    const block = page.slice(renderStart, renderStart + 4200);
    assert.ok(block.includes('id={placement === "home" ? "home-mixtapes" : "mixtapes-discovery"} data-home-mixtapes="true"'));
    assert.ok(block.includes('className="home-mixtape-shelf"'), "uses the isolated Mixtape shelf, not locked Home card geometry");
    assert.ok(block.includes('data-home-mixtapes-empty="true"'), "empty state");
    assert.ok(block.includes('data-home-mixtapes-loading="true"'), "loading state");
    assert.ok(block.includes('onClick={() => handleNav("Mixtapes")}>Open Mixtapes</button>'), "Home links to the Mixtapes destination");

    const homeStart = page.indexOf('view === "Home" && !search.trim()');
    const subscription = page.indexOf('className="subscription-section"', homeStart);
    const homeSection = page.indexOf('{renderMixtapeDiscovery("home")}', homeStart);
    const forYou = page.indexOf('aria-label="For You Recommendations"', homeStart);
    assert.ok(homeStart > 0 && subscription > homeStart, "Home block located");
    assert.ok(homeSection > subscription && homeSection < forYou, "Mixtapes is the first Home content section, ahead of recommendations");
    assert.match(page, /\) : view === "Mixtapes" \? \(\s*renderMixtapeDiscovery\("page"\)/, "Mixtapes destination renders the same discovery section");
    assert.match(page, /type View = [^;]*"Mixtapes"/);
    assert.match(page, /if \(\(view !== "Home" && view !== "Mixtapes"\) \|\| !accountUserId\)/, "shelf loads for Home and Mixtapes");
    assert.doesNotMatch(page, /homeMixtapesEnabled|isHomeMixtapeSectionEnabled/, "no switch can hide Mixtapes");
    assert.ok(page.includes("loadHomeMixtapeShelf(supabase as unknown as HomeMixtapeClient)"), "reads public.mixtapes via the RLS-bound client");
    assert.doesNotMatch(page, /selectHomeMixtapeAlbums/, "album-category stand-in removed");
    assert.match(readFileSync(path.join(root, "app/layout.tsx"), "utf8"), /import "\.\/mdb-home-mixtapes\.css";/);
}

console.log("home-mixtape-discovery.test.mjs PASS");
