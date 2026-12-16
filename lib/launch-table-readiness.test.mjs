import assert from "node:assert/strict";
import { createTsJiti } from "./test-ts-jiti.mjs";

const jiti = createTsJiti();
const { classifyLaunchTableProbe, probeLaunchTable } = jiti("./launch-table-readiness.ts");

assert.deepEqual(
    classifyLaunchTableProbe("platform_errors", {
        error: { code: "PGRST205", message: "Could not find the table 'public.platform_errors' in the schema cache" },
    }),
    {
        name: "platform_errors",
        ok: false,
        message: "Missing table or API exposure: Could not find the table 'public.platform_errors' in the schema cache",
    },
);

assert.deepEqual(
    classifyLaunchTableProbe("platform_errors", {
        error: { code: "42P01", message: 'relation "public.platform_errors" does not exist' },
    }),
    {
        name: "platform_errors",
        ok: false,
        message: 'Missing table or API exposure: relation "public.platform_errors" does not exist',
    },
);

assert.deepEqual(
    classifyLaunchTableProbe("profiles", { error: null, status: 200 }),
    { name: "profiles", ok: true, message: "Ready" },
);

assert.deepEqual(
    classifyLaunchTableProbe("profiles", { error: null, status: 503 }),
    { name: "profiles", ok: false, message: "Launch table probe HTTP 503" },
);

assert.deepEqual(
    classifyLaunchTableProbe("support_tickets", {
        error: { code: "42501", message: "permission denied for table support_tickets" },
    }),
    {
        name: "support_tickets",
        ok: false,
        message: "permission denied for table support_tickets",
    },
);

const existingTable = await probeLaunchTable(
    {
        from: () => ({
            select: () => ({
                limit: async () => ({ error: null, status: 200, data: [] }),
            }),
        }),
    },
    "profiles",
);
assert.deepEqual(existingTable, { name: "profiles", ok: true, message: "Ready" });

const missingTable = await probeLaunchTable(
    {
        from: () => ({
            select: () => ({
                limit: async () => ({
                    error: { code: "PGRST205", message: "Could not find the table 'public.platform_errors' in the schema cache" },
                    status: 404,
                }),
            }),
        }),
    },
    "platform_errors",
);
assert.equal(missingTable.ok, false);
assert.match(missingTable.message, /Missing table or API exposure/);

console.log("launch-table-readiness.test.mjs passed");