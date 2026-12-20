export type FollowApiState = {
    isFollowing: boolean;
    isMutual: boolean;
    followerCount: number;
};

/** Normalizes GET/POST `/api/follows` JSON bodies for FollowButton state. */
export function parseFollowApiState(data: unknown): FollowApiState {
    const record = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
    return {
        isFollowing: Boolean(record.isFollowing),
        isMutual: Boolean(record.isMutual),
        followerCount: Number(record.followerCount || 0),
    };
}