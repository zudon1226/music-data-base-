export const COPYRIGHT_CLAIM_STATUSES = [
    "open",
    "reviewing",
    "upheld",
    "rejected",
    "withdrawn",
    "resolved",
] as const;
export type CopyrightClaimStatus = (typeof COPYRIGHT_CLAIM_STATUSES)[number];

export const RIGHTS_HOLDER_POLICY_ACTIONS = [
    "allow_authorized_use",
    "allow_and_track_usage",
    "claim_future_revenue",
    "geo_restrict",
    "block_unauthorized",
] as const;
export type RightsHolderPolicyAction = (typeof RIGHTS_HOLDER_POLICY_ACTIONS)[number];

export const RIGHTS_HOLDER_VERIFICATION_STATUSES = [
    "pending",
    "verified",
    "suspended",
    "revoked",
] as const;
export type RightsHolderVerificationStatus = (typeof RIGHTS_HOLDER_VERIFICATION_STATUSES)[number];

export type CopyrightClaimRecord = {
    id: string;
    contentType: string;
    contentId: string;
    claimantRightsHolderId: string | null;
    claimantUserId: string | null;
    status: CopyrightClaimStatus;
    policyActionApplied: string;
    territory: string;
    evidence: Record<string, unknown>;
    createdAt: string;
    updatedAt: string;
};

export type CatalogRecordingDjAuthorization = {
    id: string;
    rightsHolderId: string;
    songId: string | null;
    recordingTitle: string;
    isrc: string;
    compositionRightsNote: string;
    authorizedForDjMix: boolean;
    territories: string[];
    expiresAt: string | null;
};