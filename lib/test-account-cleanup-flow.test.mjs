/**
 * Test Account Cleanup Center: review → dry run → confirm → delete flow, including Cancel.
 * Run: node lib/test-account-cleanup-flow.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTsJiti } from "./test-ts-jiti.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(path.join(root, rel), "utf8");
const flow = createTsJiti()("./test-account-cleanup-flow.ts");

const ACCOUNT_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ACCOUNT_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const disposable = { isProtected: false };
const protectedAccount = { isProtected: true };
const safePreview = { safeToDelete: true, blockReasons: [] };
const blockedPreview = { safeToDelete: false, blockReasons: ["Account has uploads"] };

let fetchCalls = 0;
globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error("cleanup flow transitions must not issue requests");
};

function confirmedFor(userId, preview = safePreview) {
    let state = flow.selectCleanupAccount(flow.initialCleanupFlowState(), userId);
    state = flow.recordCleanupDryRun(state, userId, preview);
    state = flow.setCleanupConfirmChecked(state, true);
    return flow.setCleanupConfirmText(state, flow.CLEANUP_DELETE_CONFIRM_TEXT);
}

// --- Stages ---
{
    let state = flow.initialCleanupFlowState();
    assert.equal(flow.resolveCleanupFlowStage(state), "review");
    state = flow.selectCleanupAccount(state, ACCOUNT_A);
    assert.equal(flow.resolveCleanupFlowStage(state), "selected");
    assert.equal(flow.canOfferCleanupDeletion(state, disposable), false, "no delete controls before a dry run");
    state = flow.recordCleanupDryRun(state, ACCOUNT_A, safePreview);
    assert.equal(flow.resolveCleanupFlowStage(state), "previewed");
    state = flow.setCleanupConfirmChecked(state, true);
    assert.equal(flow.resolveCleanupFlowStage(state), "confirming");
}

// --- Cancel at the review/selection stage ---
{
    const selected = flow.selectCleanupAccount(flow.initialCleanupFlowState(), ACCOUNT_A);
    const cleared = flow.clearCleanupSelection();
    assert.deepEqual(cleared, flow.initialCleanupFlowState());
    assert.equal(flow.resolveCleanupFlowStage(cleared), "review");
    assert.equal(selected.selectedUserId, ACCOUNT_A, "cancel does not mutate the prior state");
}

// --- Cancel the dry-run preview ---
{
    const previewed = flow.recordCleanupDryRun(
        flow.selectCleanupAccount(flow.initialCleanupFlowState(), ACCOUNT_A),
        ACCOUNT_A,
        safePreview,
    );
    const cancelled = flow.cancelCleanupPreview(previewed);
    assert.equal(cancelled.preview, null);
    assert.equal(cancelled.selectedUserId, ACCOUNT_A, "account stays selected for another review");
    assert.equal(flow.resolveCleanupFlowStage(cancelled), "selected");
    assert.equal(flow.canOfferCleanupDeletion(cancelled, disposable), false, "delete needs a fresh dry run");
}

// --- Cancel a pending deletion (checkbox ticked and DELETE typed) ---
{
    const ready = confirmedFor(ACCOUNT_A);
    assert.equal(flow.canSubmitCleanupDeletion(ready, disposable, ""), true);
    const aborted = flow.cancelCleanupDeletion(ready);
    assert.equal(aborted.confirmChecked, false);
    assert.equal(aborted.confirmText, "");
    assert.equal(aborted.preview, null);
    assert.equal(flow.canSubmitCleanupDeletion(aborted, disposable, ""), false);
    assert.equal(flow.resolveCleanupFlowStage(aborted), "selected");

    const partial = flow.setCleanupConfirmText(
        flow.recordCleanupDryRun(flow.selectCleanupAccount(flow.initialCleanupFlowState(), ACCOUNT_A), ACCOUNT_A, safePreview),
        "DEL",
    );
    assert.equal(flow.resolveCleanupFlowStage(partial), "confirming");
    assert.equal(flow.canSubmitCleanupDeletion(flow.cancelCleanupDeletion(partial), disposable, ""), false);
}

// --- Cancel is unavailable only while a delete request is already in flight ---
assert.equal(flow.canCancelCleanupFlow(""), true);
assert.equal(flow.canCancelCleanupFlow("dry-run"), true);
assert.equal(flow.canCancelCleanupFlow("set-label"), true);
assert.equal(flow.canCancelCleanupFlow("delete"), false);
assert.equal(flow.canSubmitCleanupDeletion(confirmedFor(ACCOUNT_A), disposable, "delete"), false);
assert.equal(flow.canSubmitCleanupDeletion(confirmedFor(ACCOUNT_A), disposable, "dry-run"), false);

// --- Explicit confirmation is still required ---
{
    const base = confirmedFor(ACCOUNT_A);
    for (const text of ["delete", " DELETE", "DELETE ", "DELET", ""]) {
        assert.equal(flow.canSubmitCleanupDeletion(flow.setCleanupConfirmText(base, text), disposable, ""), false, `rejects "${text}"`);
    }
    assert.equal(flow.canSubmitCleanupDeletion(flow.setCleanupConfirmChecked(base, false), disposable, ""), false);
}

// --- Appearing in the review list never makes an account deletable ---
{
    const listed = flow.selectCleanupAccount(flow.initialCleanupFlowState(), ACCOUNT_A);
    assert.equal(flow.canOfferCleanupDeletion(listed, disposable), false);
    assert.equal(flow.canSubmitCleanupDeletion(listed, disposable, ""), false);
}

// --- Protected real users stay undeletable, even with a safe preview and full confirmation ---
assert.equal(flow.canOfferCleanupDeletion(confirmedFor(ACCOUNT_A), protectedAccount), false);
assert.equal(flow.canSubmitCleanupDeletion(confirmedFor(ACCOUNT_A), protectedAccount, ""), false);
assert.equal(flow.canSubmitCleanupDeletion(confirmedFor(ACCOUNT_A, blockedPreview), disposable, ""), false);
assert.equal(flow.canSubmitCleanupDeletion(confirmedFor(ACCOUNT_A), null, ""), false);

// --- A preview for another account, or a stale response, never enables deletion ---
{
    let state = flow.selectCleanupAccount(flow.initialCleanupFlowState(), ACCOUNT_A);
    state = flow.recordCleanupDryRun(state, ACCOUNT_B, safePreview);
    assert.equal(state.preview, null, "dry run for a different account is ignored");
    let switched = flow.recordCleanupDryRun(state, ACCOUNT_A, safePreview);
    switched = flow.selectCleanupAccount(switched, ACCOUNT_B);
    assert.equal(switched.preview, null, "switching accounts clears the preview");
    const switchedWhileConfirming = flow.selectCleanupAccount(confirmedFor(ACCOUNT_A), ACCOUNT_B);
    assert.equal(switchedWhileConfirming.confirmChecked, false, "switching accounts clears the checkbox");
    assert.equal(switchedWhileConfirming.confirmText, "", "switching accounts clears typed DELETE");
    assert.equal(flow.canSubmitCleanupDeletion(switchedWhileConfirming, disposable, ""), false, "new account needs a fresh preview and confirmation");
    const switchedBack = flow.selectCleanupAccount(switchedWhileConfirming, ACCOUNT_A);
    assert.equal(flow.canSubmitCleanupDeletion(switchedBack, disposable, ""), false, "returning to an account requires a fresh preview and confirmation");
    const afterCancel = flow.recordCleanupDryRun(flow.clearCleanupSelection(), ACCOUNT_A, safePreview);
    assert.equal(afterCancel.preview, null, "dry run that returns after Cancel is ignored");
}

assert.equal(fetchCalls, 0, "no cancel or flow transition issued a request");

// --- Component wiring ---
{
    const component = read("components/test-account-cleanup-center.tsx");
    for (const stage of ["selection", "preview", "deletion"]) {
        assert.ok(component.includes(`data-cleanup-cancel="${stage}"`), `Cancel control for ${stage}`);
    }
    assert.ok(component.includes("canSubmitCleanupDeletion(flow, selectedAccount, actionLoading)"));
    assert.ok(component.includes("canOfferCleanupDeletion(flow, selectedAccount)"));
    assert.ok(component.includes("/api/launch/test-account-cleanup"));
    assert.ok(component.includes('runAction("dry-run")'));
    assert.ok(component.includes('runAction("delete"'));
    assert.ok(component.includes('setLabel("protected_real_user")'));
    const cancelHandlers = component.match(/const handleCancel(Preview|Deletion) = \(\) => \{[\s\S]*?\n {4}\};/g) || [];
    assert.equal(cancelHandlers.length, 2);
    for (const handler of cancelHandlers) {
        assert.doesNotMatch(handler, /fetch|runAction|setLabel/, "Cancel handlers never call the API");
    }
}

// --- Server keeps its own confirmation and protection checks ---
{
    const route = read("app/api/launch/test-account-cleanup/route.ts");
    assert.match(route, /confirmed\s*!==\s*true|confirmed === true/);
    assert.match(route, /"DELETE"/);
    const service = read("lib/test-account-cleanup-service.ts");
    assert.match(service, /safeToDelete/);
    assert.match(service, /protected_real_user/);
}

console.log("test-account-cleanup-flow.test.mjs PASS");
