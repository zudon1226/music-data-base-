/**
 * Regression: platform error details/message sanitization must not persist secrets.
 */
import { createTsJiti } from "./test-ts-jiti.mjs";

const jiti = createTsJiti();
const { sanitizePlatformErrorDetails, sanitizePlatformErrorMessage } = jiti("./platform-error-reporting.ts");

let failed = 0;

function assert(name, ok) {
    if (!ok) {
        failed += 1;
        console.error(`FAIL ${name}`);
    }
    else {
        console.log(`PASS ${name}`);
    }
}

const details = sanitizePlatformErrorDetails({
    authorization: "Bearer secret-token",
    safe: "visible",
    access_token: "at_leak",
    nested: { webhook_secret: "whsec_nested", note: "whsec_abc123 sk_test_xyz" },
});

assert("blocked authorization key", details.authorization === "[redacted]");
assert("blocked access_token key", details.access_token === "[redacted]");
assert("safe field preserved", details.safe === "visible");
assert("nested secret patterns redacted in values", !JSON.stringify(details).includes("whsec_abc123"));

const message = sanitizePlatformErrorMessage("Failure whsec_leak sk_test_leak Bearer eyJhbGciOiJIUzI1NiJ9.leak");
assert("message secret patterns redacted", !message.includes("whsec_leak") && message.includes("[redacted]"));

if (failed) {
    console.error(`\n${failed} platform error redaction assertion(s) failed.`);
    process.exit(1);
}

console.log("\nplatform-error-reporting redaction tests passed.");