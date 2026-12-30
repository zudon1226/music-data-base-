/**
 * Repeat-infringer enforcement — confirmed violations only (not fingerprint matches / open claims).
 */

export const REPEAT_INFRINGER_SOURCE_TYPES = [
    "dmca_notice",
    "copyright_claim",
    "admin_review",
] as const;

export type RepeatInfringerSourceType = (typeof REPEAT_INFRINGER_SOURCE_TYPES)[number];

export const VIOLATION_STATUSES = ["confirmed", "disputed", "reversed"] as const;

export const ENFORCEMENT_ACTION_TYPES = [
    "warning",
    "upload_restriction",
    "suspension",
    "termination",
    "appeal_granted",
] as const;

export function canRecordRepeatInfringerViolation(input: {
    sourceType: RepeatInfringerSourceType;
    sourceStatus: string;
}) {
    if (input.sourceType === "dmca_notice") {
        return input.sourceStatus === "actioned";
    }
    if (input.sourceType === "copyright_claim") {
        return input.sourceStatus === "upheld" || input.sourceStatus === "resolved";
    }
    if (input.sourceType === "admin_review") {
        return input.sourceStatus === "confirmed";
    }
    return false;
}

export function recommendedEnforcementAction(confirmedViolationCount: number) {
    if (confirmedViolationCount >= 3) return "suspension";
    if (confirmedViolationCount >= 2) return "upload_restriction";
    if (confirmedViolationCount >= 1) return "warning";
    return null;
}