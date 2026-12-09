/**
 * Sidekick OpenAI Responses request body (no live API).
 * Run: npx tsx lib/sidekick/sidekick-openai-responses.test.mjs
 */
import assert from "node:assert/strict";

const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
const apiKeyEnv = "OPENAI_API_KEY";
const previousApiKey = process.env[apiKeyEnv];

/** @type {Record<string, unknown> | null} */
let capturedBody = null;

const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    assert.equal(url, OPENAI_RESPONSES_URL);
    assert.equal(init?.method, "POST");
    capturedBody = JSON.parse(String(init?.body ?? "{}"));
    return new Response(JSON.stringify({ output_text: "Sidekick test reply" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
    });
};

process.env[apiKeyEnv] = "test-sidekick-key-not-real";

const { requestSidekickOpenAIReply, SIDEKICK_OPENAI_MODEL } = await import("./sidekick-openai-responses.ts");

try {
    capturedBody = null;
    const reply = await requestSidekickOpenAIReply("Hello Sidekick", []);
    assert.equal(reply, "Sidekick test reply");
    assert.ok(capturedBody, "expected fetch body to be captured");
    assert.equal(capturedBody.store, false, "Responses API store must be explicitly false");
    assert.equal(capturedBody.model, SIDEKICK_OPENAI_MODEL);
    assert.equal(typeof capturedBody.instructions, "string");
    assert.ok(Array.isArray(capturedBody.input));

    console.log("sidekick-openai-responses.test.mjs OK");
}
finally {
    globalThis.fetch = originalFetch;
    if (previousApiKey === undefined) {
        delete process.env[apiKeyEnv];
    }
    else {
        process.env[apiKeyEnv] = previousApiKey;
    }
}