/**
 * Public (pre-login) homepage content and routing. Every feature card opens an existing
 * app view after sign-in; the app shell still runs its normal role checks on arrival.
 */

import { LEGAL_POLICIES } from "@/lib/legal-policies";

export type PublicLandingFeatureId =
    | "music-streaming"
    | "video-library"
    | "podcasts"
    | "ringtone-marketplace"
    | "ringtone-creator"
    | "downloads"
    | "playlists"
    | "recently-played"
    | "favorites"
    | "mixtapes"
    | "queue";

/** Existing SPA views a landing card may open. Kept narrow so stored values can't name admin views. */
export const PUBLIC_LANDING_DESTINATION_VIEWS = [
    "Home",
    "Videos",
    "Podcasts",
    "Mixtapes",
    "Ringtone Marketplace",
    "My Ringtones",
    "My Purchased Ringtones",
    "Playlists",
    "Recently Played",
    "Liked",
    "Queue",
] as const;

export type PublicLandingDestinationView = (typeof PUBLIC_LANDING_DESTINATION_VIEWS)[number];

export type PublicLandingFeature = {
    id: PublicLandingFeatureId;
    title: string;
    description: string;
    view: PublicLandingDestinationView;
    /** Element id scrolled into view after the destination opens. */
    anchor?: string;
};

export const PUBLIC_LANDING_FEATURES: readonly PublicLandingFeature[] = [
    { id: "music-streaming", title: "Music Streaming", description: "Stream songs and albums from MDB creators.", view: "Home" },
    { id: "video-library", title: "Video Library", description: "Watch music videos and creator uploads.", view: "Videos" },
    { id: "podcasts", title: "Podcasts", description: "Listen to shows and episodes.", view: "Podcasts" },
    { id: "ringtone-marketplace", title: "Ringtone Marketplace", description: "Find ringtones for Android and iPhone.", view: "Ringtone Marketplace" },
    { id: "ringtone-creator", title: "Ringtone Creator", description: "Cut your own ringtone from a track.", view: "My Ringtones" },
    { id: "downloads", title: "Downloads", description: "Download the ringtones you've collected.", view: "My Purchased Ringtones" },
    { id: "playlists", title: "Playlists", description: "Build and manage your playlists.", view: "Playlists" },
    { id: "recently-played", title: "Recently Played", description: "Pick up where you left off.", view: "Recently Played" },
    { id: "favorites", title: "Favorites", description: "Keep the songs and videos you love.", view: "Liked" },
    { id: "mixtapes", title: "Mixtapes", description: "Discover DJ mixtapes on MDB.", view: "Mixtapes" },
    { id: "queue", title: "Queue", description: "Line up what plays next.", view: "Queue" },
];

export const PUBLIC_LANDING_ACTIVITIES = [
    "Stream Music",
    "Watch Videos",
    "Listen to Podcasts",
    "Get Ringtones",
    "Create Ringtones",
    "Upload Content",
    "Build Playlists",
] as const;

export const PUBLIC_LANDING_SLOGAN = "STREAM • DISCOVER • CREATE • SHARE • EARN";
export const PUBLIC_LANDING_TAGLINE = "YOUR MUSIC • YOUR WORLD";
/** Primary public CTA; opens the existing Creator Registration signup (JOIN THE BETA flow). */
export const PUBLIC_LANDING_BECOME_CREATOR_LABEL = "BECOME A CREATOR";

const FOOTER_POLICY_SLUGS = ["privacy", "terms", "creator-upload", "dmca", "subscription-billing", "refunds"] as const;

/** Footer links come from the legal registry so they always match served policy routes. */
export const PUBLIC_LANDING_LEGAL_LINKS: ReadonlyArray<{ label: string; href: string }> = [
    ...FOOTER_POLICY_SLUGS.map((slug) => {
        const policy = LEGAL_POLICIES.find((entry) => entry.slug === slug);
        if (!policy) throw new Error(`Missing legal policy: ${slug}`);
        return { label: policy.title, href: policy.publicPath };
    }),
    { label: "Account Deletion", href: "/account-deletion" },
];

export const PUBLIC_LANDING_DESTINATION_KEY = "mdb_public_landing_destination_v1";

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function getPublicLandingFeature(id: string) {
    return PUBLIC_LANDING_FEATURES.find((feature) => feature.id === id) || null;
}

export function storePublicLandingDestination(storage: StorageLike | null | undefined, featureId: PublicLandingFeatureId) {
    if (!storage || !getPublicLandingFeature(featureId)) return;
    try {
        storage.setItem(PUBLIC_LANDING_DESTINATION_KEY, featureId);
    }
    catch {
        // Storage can be unavailable (private mode); the visitor still reaches login.
    }
}

export function clearPublicLandingDestination(storage: StorageLike | null | undefined) {
    try {
        storage?.removeItem(PUBLIC_LANDING_DESTINATION_KEY);
    }
    catch {
        // ignore
    }
}

/** Reads and removes the pending destination; unknown values are discarded. */
export function consumePublicLandingDestination(storage: StorageLike | null | undefined): PublicLandingFeature | null {
    if (!storage) return null;
    let raw: string | null = null;
    try {
        raw = storage.getItem(PUBLIC_LANDING_DESTINATION_KEY);
    }
    catch {
        return null;
    }
    clearPublicLandingDestination(storage);
    const feature = raw ? getPublicLandingFeature(raw.trim()) : null;
    if (!feature || !(PUBLIC_LANDING_DESTINATION_VIEWS as readonly string[]).includes(feature.view)) return null;
    return feature;
}

export function publicLandingLoginMessage(feature: PublicLandingFeature) {
    return `Log in or create a free account to open ${feature.title}.`;
}
