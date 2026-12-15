import assert from "node:assert/strict";
import { createTsJiti } from "./test-ts-jiti.mjs";

const { resolveAuthLoginCredentials } = createTsJiti()("./auth-login-credentials.ts");

function input(name, value) {
    return {
        name,
        value,
        tagName: "INPUT",
    };
}

class FakeForm {
    constructor(entries, inputs) {
        this._entries = entries;
        this._inputs = inputs;
    }
    querySelector(selector) {
        if (selector === 'input[name="email"]') return this._inputs.email;
        if (selector === 'input[name="password"]') return this._inputs.password;
        return null;
    }
    get(name) {
        const row = this._entries.find(([key]) => key === name);
        return row ? row[1] : null;
    }
}

globalThis.FormData = class {
    constructor(form) {
        this._form = form;
    }
    get(name) {
        return this._form.get(name);
    }
};

const staleState = { email: "state@x.com", password: "state-wrong" };
const form = new FakeForm(
    [
        ["email", "dom@mdb-staging.invalid"],
        ["password", "dom-correct-password"],
    ],
    {
        email: input("email", "dom@mdb-staging.invalid"),
        password: input("password", "dom-correct-password"),
    },
);

const resolved = resolveAuthLoginCredentials(form, staleState);
assert.equal(resolved.email, "dom@mdb-staging.invalid");
assert.equal(resolved.password, "dom-correct-password");
assert.equal(resolved.sources.email, "dom");
assert.equal(resolved.sources.password, "dom");

const stateOnly = resolveAuthLoginCredentials(null, {
    email: "a@b.co",
    password: "pw",
});
assert.deepEqual(stateOnly.sources, { email: "state", password: "state" });

console.log("auth-login-credentials.test.mjs passed");