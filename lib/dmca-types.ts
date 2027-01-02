export const DMCA_NOTICE_STATUSES = [
    "received",
    "processing",
    "actioned",
    "rejected",
] as const;
export type DmcaNoticeStatus = (typeof DMCA_NOTICE_STATUSES)[number];

export const DMCA_NOTICE_KINDS = ["formal_dmca", "takedown_request"] as const;
export type DmcaNoticeKind = (typeof DMCA_NOTICE_KINDS)[number];

export const DMCA_COUNTER_STATUSES = [
    "received",
    "processing",
    "accepted",
    "rejected",
] as const;

/** Formal DMCA notices are distinct from ordinary copyright_claims rows. */
export function isFormalDmcaNoticeKind(kind: string) {
    return kind === "formal_dmca" || kind === "takedown_request";
}