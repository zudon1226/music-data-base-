/**
 * Public signup has two entry points: Listener SIGN UP and creator JOIN THE BETA.
 * Both reuse the same Supabase signUp + email confirmation + server-side activation;
 * this only decides which account types each form may submit.
 */

import { normalizeSignupAccountType, type SignupAccountType } from "@/lib/signup-account-type";

export type SignupAudience = "listener" | "creator";

export const CREATOR_SIGNUP_ACCOUNT_TYPES = [
    "artist",
    "producer",
    "artist_producer",
    "podcaster",
    "dj",
    "sound_system",
] as const satisfies readonly SignupAccountType[];

export type CreatorSignupAccountType = (typeof CREATOR_SIGNUP_ACCOUNT_TYPES)[number];

export const CREATOR_SIGNUP_TYPE_DETAILS: Record<CreatorSignupAccountType, { label: string; description: string }> = {
    artist: { label: "Artist", description: "Upload songs, albums and music videos to your Artist studio." },
    producer: { label: "Producer", description: "Upload beats and instrumentals to your Producer studio." },
    artist_producer: { label: "Artist & Producer", description: "One account with both the Artist and Producer studios." },
    podcaster: { label: "Podcaster", description: "Publish audio and video podcasts once an admin approves your studio." },
    dj: { label: "DJ", description: "Upload mixtapes and DJ performances once an admin approves your DJ Studio access." },
    sound_system: {
        label: "Sound System",
        description: "Represent a sound system and publish authorized mixtapes once an admin approves your account.",
    },
};

export const CREATOR_SIGNUP_STEPS = [
    "Choose your creator type.",
    "Create your account and accept the Creator / Upload Agreement.",
    "Confirm your email address, then log in.",
    "Artists and producers go straight to their studio. Podcasters can publish after admin approval.",
] as const;

export const CREATOR_SIGNUP_TITLE = "Creator Registration";
export const CREATOR_SIGNUP_KICKER = "MDB PUBLIC BETA";
export const CREATOR_SIGNUP_SUBTITLE =
    "Free during the beta. No invite code required; paid sales and payouts stay off until launch.";
export const CREATOR_SIGNUP_TYPE_LEGEND = "Choose your creator type";
export const CREATOR_SIGNUP_STEPS_TITLE = "How creator onboarding works";
export const CREATOR_SIGNUP_SUBMIT_LABEL = "Create creator account";
export const CREATOR_SIGNUP_BUSY_LABEL = "Creating account...";
export const SIGNUP_PASSWORD_MIN_LENGTH = 6;
export const LISTENER_SIGNUP_SUBTITLE =
    "Create a free Listener account to stream music, videos, podcasts and ringtones. No invite code required — confirm your email to activate it.";

export function isCreatorSignupAccountType(value: unknown): value is CreatorSignupAccountType {
    return (CREATOR_SIGNUP_ACCOUNT_TYPES as readonly string[]).includes(String(value));
}

/**
 * Account type a signup form is allowed to submit. Listener signup is always Listener;
 * creator signup only accepts the four creator types. Anything else returns null.
 * Creator registration opens with the Listener default still selected, so it returns null
 * until the applicant picks a creator type.
 */
export function resolveAudienceSignupAccountType(audience: SignupAudience, selected: unknown): SignupAccountType | null {
    if (audience === "listener") return "listener";
    const normalized = normalizeSignupAccountType(selected);
    return isCreatorSignupAccountType(normalized) ? normalized : null;
}

export type CreatorSignupField = "accountType" | "name" | "email" | "password" | "legal";

export type CreatorSignupFormInput = {
    accountType: unknown;
    name: string;
    email: string;
    password: string;
    acceptTerms: boolean;
    acceptPrivacy: boolean;
    acceptCreatorUpload: boolean;
};

const SIGNUP_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** First problem with the creator signup form, in on-screen order, or null when it can be submitted. */
export function validateCreatorSignupForm(input: CreatorSignupFormInput): { field: CreatorSignupField; message: string } | null {
    if (!resolveAudienceSignupAccountType("creator", input.accountType)) {
        return { field: "accountType", message: "Choose Artist, Producer, Artist & Producer, or Podcaster." };
    }
    if (!input.name.trim()) {
        return { field: "name", message: "Enter your name or artist name." };
    }
    const email = input.email.trim();
    if (!email) {
        return { field: "email", message: "Enter your email address." };
    }
    if (!SIGNUP_EMAIL_PATTERN.test(email)) {
        return { field: "email", message: "Enter a valid email address." };
    }
    if (input.password.length < SIGNUP_PASSWORD_MIN_LENGTH) {
        return { field: "password", message: `Use a password with at least ${SIGNUP_PASSWORD_MIN_LENGTH} characters.` };
    }
    if (!input.acceptTerms || !input.acceptPrivacy || !input.acceptCreatorUpload) {
        return { field: "legal", message: "Accept the Terms of Service, Privacy Policy and Creator / Upload Agreement." };
    }
    return null;
}

/** Element to focus for a creator signup validation error. */
export function creatorSignupFieldSelector(field: CreatorSignupField): string {
    if (field === "legal") return '.auth-legal-acceptance input[type="checkbox"]:not(:checked)';
    return `[name="${field}"]`;
}

export function signupAudienceForAccountType(accountType: unknown): SignupAudience {
    return isCreatorSignupAccountType(normalizeSignupAccountType(accountType)) ? "creator" : "listener";
}
