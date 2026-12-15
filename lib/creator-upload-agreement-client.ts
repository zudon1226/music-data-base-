import { CREATOR_UPLOAD_AGREEMENT_POLICY_VERSION } from "@/lib/creator-upload-agreement-ui";

export type LegalAcceptanceRow = {
    policy_type?: string;
    policy_version?: string;
};

export function hasCurrentCreatorUploadAcceptance(acceptances: unknown): boolean {
    const rows = Array.isArray(acceptances) ? acceptances as LegalAcceptanceRow[] : [];
    return rows.some((row) =>
        row.policy_type === "creator_upload"
        && row.policy_version === CREATOR_UPLOAD_AGREEMENT_POLICY_VERSION);
}

type LegalAcceptancesFetchFn = (
    path: string,
    init?: RequestInit & { requireAuth?: boolean },
) => Promise<Response>;

export async function loadCreatorUploadAgreementAccepted(
    fetchFn: LegalAcceptancesFetchFn,
    userId: string,
): Promise<boolean> {
    if (!userId) {
        return false;
    }
    const response = await fetchFn(`/api/legal/acceptances?userId=${encodeURIComponent(userId)}`, {
        cache: "no-store",
        requireAuth: true,
    });
    const data = await response.json().catch(() => ({})) as { acceptances?: unknown };
    if (!response.ok) {
        return false;
    }
    return hasCurrentCreatorUploadAcceptance(data.acceptances);
}