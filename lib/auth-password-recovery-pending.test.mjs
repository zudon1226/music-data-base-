/**
 * Password recovery Vercel-protection resume helpers.
 */
import assert from "node:assert/strict";
import {
    hashFragmentIndicatesPasswordRecovery,
    isPasswordRecoveryEntryUrl,
    MDB_PW_RECOVER_QUERY,
    MDB_PW_RECOVER_QUERY_VALUE,
    restorePasswordRecoveryHashFromStorage,
    searchParamsIndicatePasswordRecovery,
    withPasswordRecoveryEntryQuery,
} from "./auth-password-recovery-pending.ts";

assert.equal(hashFragmentIndicatesPasswordRecovery("#access_token=x&type=recovery&refresh_token=y"), true);
assert.equal(hashFragmentIndicatesPasswordRecovery("#type=signup"), false);

assert.equal(
    searchParamsIndicatePasswordRecovery(`?${MDB_PW_RECOVER_QUERY}=${MDB_PW_RECOVER_QUERY_VALUE}`),
    true,
);

const preview = "https://music-data-base-pwa-clean-git-baseline-recovered-6scoc58xy.vercel.app";
const withQuery = withPasswordRecoveryEntryQuery(preview);
assert.match(withQuery, /^https:\/\/.*\.vercel\.app\/\?mdb_pwrecover=1$/);

const previousWindow = globalThis.window;
try {
    const storage = new Map();
    const browserWindow = {
        location: {
            pathname: "/",
            search: `?${MDB_PW_RECOVER_QUERY}=${MDB_PW_RECOVER_QUERY_VALUE}`,
            hash: "",
            href: `https://example.vercel.app/?${MDB_PW_RECOVER_QUERY}=${MDB_PW_RECOVER_QUERY_VALUE}`,
        },
        history: { replaceState() {} },
        sessionStorage: {
            getItem: (k) => storage.get(k) ?? null,
            setItem: (k, v) => storage.set(k, v),
            removeItem: (k) => storage.delete(k),
        },
    };
    globalThis.window = browserWindow;
    global.window = browserWindow;
    assert.equal(isPasswordRecoveryEntryUrl(), true);
    assert.equal(
        hashFragmentIndicatesPasswordRecovery("#access_token=opaque&type=recovery"),
        true,
    );

    storage.set(
        "mdb_auth_recovery_hash_v1",
        JSON.stringify({ hash: "#access_token=opaque&type=recovery", savedAt: Date.now() }),
    );
    browserWindow.location.hash = "";
    let replacedUrl = "";
    browserWindow.history.replaceState = (_s, _t, url) => {
        replacedUrl = url;
    };
    assert.equal(restorePasswordRecoveryHashFromStorage(), true);
    assert.match(replacedUrl, /type=recovery/);
}
finally {
    globalThis.window = previousWindow;
    global.window = previousWindow;
}

console.log("auth-password-recovery-pending.test.mjs: PASS");