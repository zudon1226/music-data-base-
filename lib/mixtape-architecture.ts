/**
 * Mixtape product architecture — kinds and publish gates (no database coupling).
 * DJ / sound-system continuous mixes must not use artist ownership declarations.
 */

export const MIXTAPE_KINDS = ["artist_multitrack", "dj_continuous"] as const;
export type MixtapeKind = (typeof MIXTAPE_KINDS)[number];

export const COPYRIGHT_REVIEW_STATUSES = [
    "not_required",
    "pending",
    "in_review",
    "cleared",
    "blocked",
    "expired",
] as const;
export type CopyrightReviewStatus = (typeof COPYRIGHT_REVIEW_STATUSES)[number];

export type MixtapePublishPolicy = {
    mixtapeKind: MixtapeKind;
    copyrightReviewStatus: CopyrightReviewStatus;
    allowPublicStreaming: boolean;
    allowDownload: boolean;
    allowMonetization: boolean;
    hasVerifiedRightsBasis: boolean;
};

/** Default policy for new DJ continuous uploads — private until legal ops clears. */
export function defaultDjContinuousPublishPolicy(): MixtapePublishPolicy {
    return {
        mixtapeKind: "dj_continuous",
        copyrightReviewStatus: "pending",
        allowPublicStreaming: false,
        allowDownload: false,
        allowMonetization: false,
        hasVerifiedRightsBasis: false,
    };
}

/** Artist multitrack may publish when clear moderation + creator agreement (fingerprint optional later). */
export function defaultArtistMultitrackPublishPolicy(): MixtapePublishPolicy {
    return {
        mixtapeKind: "artist_multitrack",
        copyrightReviewStatus: "not_required",
        allowPublicStreaming: true,
        allowDownload: false,
        allowMonetization: false,
        hasVerifiedRightsBasis: true,
    };
}

export type MixtapePublishGateResult =
    | { allowed: true }
    | { allowed: false; reason: string; code: string };

/**
 * Whether a mixtape may be set to `published` for public catalog.
 * Beta: monetization always blocked at gate regardless of flags.
 */
export function evaluateMixtapePublishGate(policy: MixtapePublishPolicy): MixtapePublishGateResult {
    if (policy.allowMonetization) {
        return {
            allowed: false,
            code: "BETA_MONETIZATION_LOCKED",
            reason: "Mixtape monetization is not available during the public beta.",
        };
    }
    if (policy.copyrightReviewStatus === "blocked" || policy.copyrightReviewStatus === "expired") {
        return {
            allowed: false,
            code: "COPYRIGHT_REVIEW_BLOCKED",
            reason: "Copyright review status blocks public publishing.",
        };
    }
    if (policy.mixtapeKind === "dj_continuous") {
        if (!policy.hasVerifiedRightsBasis) {
            return {
                allowed: false,
                code: "DJ_RIGHTS_BASIS_UNVERIFIED",
                reason: "DJ and sound-system mixes cannot be published publicly until copyright review confirms an applicable rights basis.",
            };
        }
        if (policy.copyrightReviewStatus !== "cleared") {
            return {
                allowed: false,
                code: "DJ_COPYRIGHT_REVIEW_INCOMPLETE",
                reason: "DJ mixes require copyright review status cleared before public publishing.",
            };
        }
        if (!policy.allowPublicStreaming) {
            return {
                allowed: false,
                code: "DJ_STREAMING_DISABLED",
                reason: "Public streaming is disabled for this DJ mix until policy allows it.",
            };
        }
    }
    return { allowed: true };
}