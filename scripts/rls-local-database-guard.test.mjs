/**
 * RLS local database guard tests (no database connection).
 */
import assert from "node:assert/strict";
import {
    validateLocalRlsDatabaseTarget,
    LOCAL_RLS_CONFIRM_ENV,
    LOCAL_RLS_CONFIRM_VALUE,
    isExplicitLocalDatabaseHost,
} from "./rls-local-database-guard.mjs";

function envWithConfirm(extra = {}) {
    return { [LOCAL_RLS_CONFIRM_ENV]: LOCAL_RLS_CONFIRM_VALUE, ...extra };
}

assert.equal(isExplicitLocalDatabaseHost("127.0.0.1"), true);
assert.equal(isExplicitLocalDatabaseHost("localhost"), true);
assert.equal(isExplicitLocalDatabaseHost("::1"), true);
assert.equal(isExplicitLocalDatabaseHost("10.0.0.5"), false);
assert.equal(isExplicitLocalDatabaseHost("aehuszoadgqtbkxsliyy.supabase.co"), false);

const localOk = validateLocalRlsDatabaseTarget(
    "postgresql://postgres:secret@127.0.0.1:54322/postgres",
    envWithConfirm(),
);
assert.equal(localOk.allowed, true);

const localhostOk = validateLocalRlsDatabaseTarget(
    "postgres://postgres@localhost:5432/postgres",
    envWithConfirm(),
);
assert.equal(localhostOk.allowed, true);

const missing = validateLocalRlsDatabaseTarget("", envWithConfirm());
assert.equal(missing.allowed, false);

const remote = validateLocalRlsDatabaseTarget(
    "postgresql://postgres@203.0.113.10:5432/postgres",
    envWithConfirm(),
);
assert.equal(remote.allowed, false);
assert.match(remote.reason, /non-local/i);

const productionRef = validateLocalRlsDatabaseTarget(
    "postgresql://postgres@127.0.0.1:54322/postgres?options=project%3Daehuszoadgqtbkxsliyy",
    envWithConfirm(),
);
assert.equal(productionRef.allowed, false);
assert.match(productionRef.reason, /forbidden/i);

const stagingHost = validateLocalRlsDatabaseTarget(
    "postgresql://postgres:pwd@db.jzlegcbotqfzevtczwhx.supabase.co:5432/postgres",
    envWithConfirm(),
);
assert.equal(stagingHost.allowed, false);

const noConfirm = validateLocalRlsDatabaseTarget(
    "postgresql://postgres@127.0.0.1:54322/postgres",
    {},
);
assert.equal(noConfirm.allowed, false);
assert.match(noConfirm.reason, /MDB_LOCAL_RLS_APPLY_CONFIRM/);

const badScheme = validateLocalRlsDatabaseTarget(
    "mysql://postgres@127.0.0.1:3306/app",
    envWithConfirm(),
);
assert.equal(badScheme.allowed, false);

console.log("PASS rls-local-database-guard");