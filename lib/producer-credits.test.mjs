import assert from "node:assert/strict";
import {
    creditsFromLegacyFields,
    formatProducerCreditsLabel,
    legacyFieldsFromProducerCredits,
    normalizeProducerCreditsInput,
    parseProducerCreditsFromRow,
    producerCreditsColumnFallbackBlocked,
    producerCreditsRequireJsonbColumn,
} from "./producer-credits.ts";

const ok = normalizeProducerCreditsInput([
    { producerProfileId: "550e8400-e29b-41d4-a716-446655440000", displayName: "Ace" },
    { displayName: "Guest Producer" },
]);
assert.equal(ok.ok, true);
if (ok.ok) {
    assert.equal(ok.credits.length, 2);
    assert.equal(legacyFieldsFromProducerCredits(ok.credits).producer, "Ace");
}

const legacy = parseProducerCreditsFromRow({
    producer: "Legacy Name",
    producer_id: "550e8400-e29b-41d4-a716-446655440001",
});
assert.equal(legacy.length, 1);
assert.equal(legacy[0].displayName, "Legacy Name");

assert.equal(formatProducerCreditsLabel([
    { producerProfileId: null, displayName: "A" },
    { producerProfileId: null, displayName: "B" },
    { producerProfileId: null, displayName: "C" },
]), "A, B & C");

assert.deepEqual(creditsFromLegacyFields("", ""), []);

assert.equal(producerCreditsRequireJsonbColumn([{ producerProfileId: null, displayName: "One" }]), false);
assert.equal(producerCreditsRequireJsonbColumn([
    { producerProfileId: null, displayName: "A" },
    { producerProfileId: null, displayName: "B" },
]), true);
assert.equal(producerCreditsColumnFallbackBlocked({
    producer_credits: [{ producerProfileId: null, displayName: "A" }, { producerProfileId: null, displayName: "B" }],
}).blocked, true);

console.log("producer-credits.test.mjs: PASS");