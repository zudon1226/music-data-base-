/**
 * Authenticated Creator Studio entry (upload workspace + role-gated studios).
 * Navigation only — does not create accounts or elevate privileges.
 */

import {
    resolveDesktopNavCapabilities,
    shouldShowUploadControl,
    type DesktopNavAccessContext,
} from "@/lib/desktop-app-navigation";

export const CREATOR_STUDIO_ENTRY_ATTRIBUTE = "data-creator-studio-entry";

export function shouldShowCreatorStudioEntry(access: DesktopNavAccessContext): boolean {
    if (!access.isAuthenticated || !access.accountUserId?.trim()) {
        return false;
    }
    if (!access.isPlatformOwner && access.authorizationReady === false) {
        return false;
    }
    const capabilities = resolveDesktopNavCapabilities(access);
    return (
        capabilities.canUpload
        || capabilities.canPodcastStudio
        || capabilities.canArtistDashboard
        || capabilities.canProducerDashboard
        || capabilities.canMixtapeStudio
    );
}

export function creatorStudioEntryOpensUploadWorkspace(access: DesktopNavAccessContext): boolean {
    return shouldShowUploadControl(access);
}

export function creatorStudioEntryPodcastOnly(access: DesktopNavAccessContext): boolean {
    const capabilities = resolveDesktopNavCapabilities(access);
    return capabilities.canPodcastStudio && !capabilities.canUpload;
}