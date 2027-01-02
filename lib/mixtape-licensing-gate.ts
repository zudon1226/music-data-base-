import type { CopyrightReviewStatus } from "@/lib/mixtape-architecture";

export type DjLicensingRow = {
    copyright_review_status?: string | null;
    rights_basis_code?: string | null;
    rights_basis_expires_at?: string | null;
};

const REVOKED_CODES = new Set(["revoked", "expired", ""]);

export function evaluateDjLicensingAuthorization(row: DjLicensingRow) {
    const review = String(row.copyright_review_status || "") as CopyrightReviewStatus;
    if (review === "blocked" || review === "expired") {
        return { ok: false as const, code: "DJ_COPYRIGHT_BLOCKED", error: "Copyright review does not allow public DJ distribution." };
    }
    if (review !== "cleared") {
        return { ok: false as const, code: "DJ_COPYRIGHT_REVIEW_INCOMPLETE", error: "DJ mix copyright review is not cleared." };
    }
    const basis = String(row.rights_basis_code || "").trim().toLowerCase();
    if (!basis || REVOKED_CODES.has(basis)) {
        return { ok: false as const, code: "DJ_RIGHTS_BASIS_MISSING", error: "Applicable licensing authorization is missing or revoked." };
    }
    if (row.rights_basis_expires_at) {
        const expires = Date.parse(String(row.rights_basis_expires_at));
        if (Number.isFinite(expires) && expires < Date.now()) {
            return { ok: false as const, code: "DJ_RIGHTS_BASIS_EXPIRED", error: "Licensing authorization has expired." };
        }
    }
    return { ok: true as const };
}