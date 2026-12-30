import {
    defaultArtistMultitrackPublishPolicy,
    defaultDjContinuousPublishPolicy,
    evaluateMixtapePublishGate,
    type CopyrightReviewStatus,
    type MixtapeKind,
} from "./mixtape-architecture";
import { evaluateDjLicensingAuthorization } from "./mixtape-licensing-gate";

export type MixtapePublishRow = {
    mixtape_kind?: string | null;
    copyright_review_status?: string | null;
    allow_public_streaming?: boolean | null;
    allow_download?: boolean | null;
    allow_monetization?: boolean | null;
    rights_basis_code?: string | null;
    rights_basis_expires_at?: string | null;
    upload_rights_basis?: string | null;
    status?: string | null;
};

export function mixtapeKindFromRow(row: MixtapePublishRow): MixtapeKind {
    return row.mixtape_kind === "dj_continuous" ? "dj_continuous" : "artist_multitrack";
}

export function publishPolicyFromRow(row: MixtapePublishRow) {
    const kind = mixtapeKindFromRow(row);
    const base = kind === "dj_continuous"
        ? defaultDjContinuousPublishPolicy()
        : defaultArtistMultitrackPublishPolicy();
    const review = String(row.copyright_review_status || base.copyrightReviewStatus) as CopyrightReviewStatus;
    const hasBasis = Boolean(String(row.rights_basis_code || "").trim())
        || String(row.upload_rights_basis) === "rights_holder_authorized"
        || String(row.upload_rights_basis) === "platform_license";
    return {
        ...base,
        copyrightReviewStatus: review,
        allowPublicStreaming: row.allow_public_streaming ?? base.allowPublicStreaming,
        allowDownload: row.allow_download ?? base.allowDownload,
        allowMonetization: row.allow_monetization ?? base.allowMonetization,
        hasVerifiedRightsBasis: kind === "artist_multitrack" ? true : hasBasis,
    };
}

export function assertMixtapePublishAllowed(row: MixtapePublishRow) {
    if (String(row.upload_rights_basis) === "blocked") {
        return { ok: false as const, status: 403, error: "This mixtape is blocked from publishing." };
    }
    const gate = evaluateMixtapePublishGate(publishPolicyFromRow(row));
    if (!gate.allowed) {
        return { ok: false as const, status: 403, error: gate.reason, code: gate.code };
    }
    if (mixtapeKindFromRow(row) === "dj_continuous") {
        const licensing = evaluateDjLicensingAuthorization(row);
        if (!licensing.ok) {
            return { ok: false as const, status: 403, error: licensing.error, code: licensing.code };
        }
    }
    return { ok: true as const };
}

export function assertMixtapeDraftUploadAllowed(row: Pick<MixtapePublishRow, "upload_rights_basis">) {
    if (String(row.upload_rights_basis) === "blocked") {
        return { ok: false as const, status: 403, error: "Uploads are blocked for this mixtape." };
    }
    return { ok: true as const };
}