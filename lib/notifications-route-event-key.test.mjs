/**
 * D10: POST /api/notifications `create` must never insert a null event_key.
 * Schema (supabase/migrations/202607160005): `event_key text not null default ''`, unique on (user_id, event_key) where event_key <> ''.
 * Run: node --import ./scripts/register-producers-route-harness.mjs lib/notifications-route-event-key.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PRODUCERS_HARNESS_USER_ID as USER_ID } from "../scripts/producers-route-harness-loader.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const migration = readFileSync(join(root, "supabase/migrations/202607160005_ringtone_phase4_processing_moderation.sql"), "utf8");
assert.match(migration, /add column if not exists event_key text not null default ''/, "event_key column contract changed; revisit D10");

globalThis.__mdbProducersRouteProbe = { writes: [] };
const { POST } = await import("../app/api/notifications/route.ts");

/** Applies the notifications.event_key column contract to an insert row, as Postgres would. */
function persistNotificationRow(row) {
    if (!Object.hasOwn(row, "event_key")) return { ...row, event_key: "" };
    if (row.event_key === null) {
        throw new Error('null value in column "event_key" of relation "notifications" violates not-null constraint');
    }
    return row;
}

async function create(fields) {
    globalThis.__mdbProducersRouteProbe = { writes: [] };
    const response = await POST(new Request("http://127.0.0.1/api/notifications", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer isolated-test-session" },
        body: JSON.stringify({ action: "create", userId: USER_ID, title: "New playlist add", body: "Song was added to Mix.", ...fields }),
    }));
    const inserts = globalThis.__mdbProducersRouteProbe.writes.filter((w) => w.op === "insert" && w.table === "notifications");
    return { status: response.status, payload: await response.json(), inserts };
}

// Client notifications send no event key (every pushNotification call in app/page.tsx): stored as '' and accepted.
for (const fields of [
    { kind: "system_announcement", itemType: "playlist", itemId: "5b686b04-0000-4000-8000-000000000000" },
    { eventKey: "" },
    { eventKey: null },
]) {
    const result = await create(fields);
    assert.equal(result.status, 200, `create without event key: ${JSON.stringify(fields)}`);
    assert.equal(result.payload.ok, true);
    assert.equal(result.inserts.length, 1);
    assert.equal(result.inserts[0].row.event_key, "");
    assert.doesNotThrow(() => persistNotificationRow(result.inserts[0].row));
}

// A supplied event key is preserved (trimmed to 180 characters) and still drives the dedupe lookup.
{
    const result = await create({ eventKey: "playlist-add:5b686b04:d8f4002a" });
    assert.equal(result.status, 200);
    assert.equal(result.inserts[0].row.event_key, "playlist-add:5b686b04:d8f4002a");
    assert.doesNotThrow(() => persistNotificationRow(result.inserts[0].row));
}
{
    const long = `k:${"x".repeat(300)}`;
    const result = await create({ eventKey: long });
    assert.equal(result.inserts[0].row.event_key, long.slice(0, 180));
}

// The pre-fix row shape is exactly what the staging database rejected in 10S.65 (§15.9).
assert.throws(() => persistNotificationRow({ user_id: USER_ID, event_key: null }), /violates not-null constraint/);

// Server-side podcast notifications stay blocked from the client.
{
    const result = await create({ kind: "podcast_episode_published" });
    assert.equal(result.status, 403);
    assert.equal(result.inserts.length, 0);
}

console.log("notifications-route-event-key.test.mjs: PASS");
