/**
 * Maps server copyright_claims rows to the legacy trust-panel shape in app/page.tsx.
 * Server fields are authoritative — never trust localStorage for admin decisions.
 */

export type TrustPanelCopyrightClaim = {
    id: string;
    itemId: string;
    itemType: "song" | "video" | "album" | "beat" | "mixtape";
    itemTitle: string;
    claimantId: string;
    claimantName: string;
    creatorName: string;
    evidenceNotes: string;
    status: "open" | "reviewing" | "resolved" | "rejected";
    createdAt: string;
    updatedAt: string;
};

function mapDbStatus(status: string): TrustPanelCopyrightClaim["status"] {
    if (status === "reviewing") return "reviewing";
    if (status === "rejected") return "rejected";
    if (status === "resolved" || status === "upheld" || status === "withdrawn") return "resolved";
    return "open";
}

function mapContentType(contentType: string): TrustPanelCopyrightClaim["itemType"] {
    if (contentType === "video") return "video";
    if (contentType === "album") return "album";
    if (contentType === "beat") return "beat";
    if (contentType === "mixtape") return "mixtape";
    return "song";
}

export function mapDbCopyrightClaimRow(row: Record<string, unknown>, context: {
    itemTitle?: string;
    creatorName?: string;
    claimantName?: string;
} = {}): TrustPanelCopyrightClaim {
    const evidence = typeof row.evidence === "object" && row.evidence
        ? row.evidence as Record<string, unknown>
        : {};
    return {
        id: String(row.id || ""),
        itemId: String(row.content_id || ""),
        itemType: mapContentType(String(row.content_type || "song")),
        itemTitle: context.itemTitle || String(evidence.itemTitle || evidence.item_title || "Catalog item"),
        claimantId: String(row.claimant_user_id || ""),
        claimantName: context.claimantName || String(evidence.claimantName || "Claimant"),
        creatorName: context.creatorName || String(evidence.creatorName || evidence.creator_name || "Creator"),
        evidenceNotes: String(evidence.notes || evidence.evidenceNotes || evidence.evidence_notes || ""),
        status: mapDbStatus(String(row.status || "open")),
        createdAt: String(row.created_at || new Date().toISOString()),
        updatedAt: String(row.updated_at || row.created_at || new Date().toISOString()),
    };
}

export function buildCopyrightClaimEvidence(input: {
    itemTitle: string;
    creatorName: string;
    evidenceNotes?: string;
}) {
    return {
        itemTitle: input.itemTitle,
        creatorName: input.creatorName,
        notes: input.evidenceNotes || "Rights review requested from the trust queue.",
    };
}