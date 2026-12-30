import { isListenerAccessMember } from "@/lib/creator-self-signup";
import type { FoundingMemberRecord } from "@/lib/founding-onboarding";

const FOUNDING_TO_CAPABILITY_ROLE: Record<string, string> = {
    founding_artist: "artist",
    founding_producer: "producer",
    founding_podcaster: "podcaster",
    founding_dj: "dj",
    founding_sound_system: "sound_system",
    founding_creator: "creator",
};

type FoundingMemberSlice = Pick<FoundingMemberRecord, "approval_status" | "founding_role" | "social_link">;

/** Explicit capability roles for approved founding creators when profile rows drift to listener. */
export function capabilityRolesForApprovedFoundingMember(member: FoundingMemberSlice | null | undefined): string[] {
    if (!member || member.approval_status !== "approved") {
        return [];
    }
    const founding = String(member.founding_role || "").trim().toLowerCase();
    const mappedCapability = FOUNDING_TO_CAPABILITY_ROLE[founding];
    if (mappedCapability) {
        return [...new Set([founding, mappedCapability])];
    }
    if (isListenerAccessMember(member)) {
        return [];
    }
    if (!founding) {
        return [];
    }
    return [founding];
}

export function approvedFoundingMemberGrantsCreatorUpload(member: FoundingMemberSlice | null | undefined): boolean {
    return capabilityRolesForApprovedFoundingMember(member).length > 0;
}