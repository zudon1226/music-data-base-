/**
 * One view-count update per video playback session.
 *
 * A session starts when a video is played and lasts until it ends, another video starts, or other media
 * takes over. Selecting the same video again inside its session (a second tap while the signed URL is
 * still loading, a re-render, a retry) is not a new play. This is client-side only: it does not make the
 * server increment atomic (see the D1 proposal).
 */
export function createVideoViewSession() {
    let activeVideoId = "";
    return {
        /** True when this play starts a new session and should send one view update. */
        shouldCountPlay(videoId: string) {
            const id = String(videoId || "").trim();
            if (!id || id === activeVideoId) {
                return false;
            }
            activeVideoId = id;
            return true;
        },
        /** Ends the session (all sessions when no ID is given), so the next play of that video counts again. */
        end(videoId?: string) {
            if (!videoId || videoId === activeVideoId) {
                activeVideoId = "";
            }
        },
        get activeVideoId() {
            return activeVideoId;
        },
    };
}

export type VideoViewSession = ReturnType<typeof createVideoViewSession>;
