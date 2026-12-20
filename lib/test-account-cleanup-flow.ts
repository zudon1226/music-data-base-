import type { TestAccountDependencyPreview } from "./test-account-cleanup";

/**
 * Client-side review → dry-run → confirm flow for the Test Account Cleanup Center.
 * Every cancel transition is local state only; none of them issue a request.
 * The server still re-checks protection and dependencies on every delete.
 */

export const CLEANUP_DELETE_CONFIRM_TEXT = "DELETE";

export type CleanupFlowStage = "review" | "selected" | "previewed" | "confirming";

export type CleanupFlowState = {
    selectedUserId: string;
    preview: TestAccountDependencyPreview | null;
    previewUserId: string;
    confirmChecked: boolean;
    confirmText: string;
};

export type CleanupActionLoading = "" | "dry-run" | "delete" | "set-label";

export function initialCleanupFlowState(): CleanupFlowState {
    return {
        selectedUserId: "",
        preview: null,
        previewUserId: "",
        confirmChecked: false,
        confirmText: "",
    };
}

export function selectCleanupAccount(state: CleanupFlowState, userId: string): CleanupFlowState {
    if (state.selectedUserId === userId) return state;
    return { ...initialCleanupFlowState(), selectedUserId: userId };
}

export function recordCleanupDryRun(
    state: CleanupFlowState,
    userId: string,
    preview: TestAccountDependencyPreview | null,
): CleanupFlowState {
    if (!preview || userId !== state.selectedUserId) return state;
    return { ...state, preview, previewUserId: userId, confirmChecked: false, confirmText: "" };
}

export function setCleanupConfirmChecked(state: CleanupFlowState, checked: boolean): CleanupFlowState {
    return { ...state, confirmChecked: checked };
}

export function setCleanupConfirmText(state: CleanupFlowState, text: string): CleanupFlowState {
    return { ...state, confirmText: text };
}

/** Dismisses the dry-run preview; the account stays selected for another review. */
export function cancelCleanupPreview(state: CleanupFlowState): CleanupFlowState {
    return { ...initialCleanupFlowState(), selectedUserId: state.selectedUserId };
}

/** Aborts a pending deletion: clears the confirmation and the preview it was based on. */
export function cancelCleanupDeletion(state: CleanupFlowState): CleanupFlowState {
    return cancelCleanupPreview(state);
}

/** Leaves the action panel entirely and returns to the review list. */
export function clearCleanupSelection(): CleanupFlowState {
    return initialCleanupFlowState();
}

export function hasCurrentCleanupPreview(state: CleanupFlowState) {
    return Boolean(state.preview && state.selectedUserId && state.previewUserId === state.selectedUserId);
}

export function resolveCleanupFlowStage(state: CleanupFlowState): CleanupFlowStage {
    if (!state.selectedUserId) return "review";
    if (!hasCurrentCleanupPreview(state)) return "selected";
    if (state.confirmChecked || state.confirmText.length > 0) return "confirming";
    return "previewed";
}

/** The delete controls are offered only after a current dry run reported the account safe. */
export function canOfferCleanupDeletion(state: CleanupFlowState, account: { isProtected: boolean } | null) {
    if (!account || account.isProtected) return false;
    return hasCurrentCleanupPreview(state) && Boolean(state.preview?.safeToDelete);
}

export function canSubmitCleanupDeletion(
    state: CleanupFlowState,
    account: { isProtected: boolean } | null,
    actionLoading: CleanupActionLoading,
) {
    return canOfferCleanupDeletion(state, account)
        && state.confirmChecked
        && state.confirmText === CLEANUP_DELETE_CONFIRM_TEXT
        && !actionLoading;
}

/** A delete request already sent cannot be recalled, so Cancel is unavailable while it runs. */
export function canCancelCleanupFlow(actionLoading: CleanupActionLoading) {
    return actionLoading !== "delete";
}
