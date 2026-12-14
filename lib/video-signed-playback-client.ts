/**
 * Browser-side signed catalog video playback (staging + Production locked refs).
 */
import { resolveBrowserSupabaseProjectSelection } from "./supabase-config";
import { isVideoSignedPlaybackEnabledForProjectRef } from "./video-playback-staging-server";

export function isSignedCatalogVideoPlaybackClientEnabled() {
    try {
        return isVideoSignedPlaybackEnabledForProjectRef(resolveBrowserSupabaseProjectSelection().projectRef);
    }
    catch {
        return false;
    }
}