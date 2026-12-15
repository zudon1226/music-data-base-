import { getCurrentPolicyVersion, getLegalPolicyByType } from "@/lib/legal-policies";

/** Server/API copy for missing creator-upload legal acceptance (keep in sync with legal-acceptance-service). */
export const CREATOR_UPLOAD_AGREEMENT_BLOCK_MESSAGE =
    "You must accept the current Creator / Upload Agreement before uploading. Review it at /legal/creator-upload and accept it during signup or from your account settings.";

export const CREATOR_UPLOAD_AGREEMENT_PUBLIC_PATH =
    getLegalPolicyByType("creator_upload")?.publicPath || "/legal/creator-upload";

export const CREATOR_UPLOAD_AGREEMENT_POLICY_VERSION = getCurrentPolicyVersion("creator_upload");

export function isCreatorUploadAgreementRequiredError(message: string) {
    const normalized = String(message || "").trim();
    if (!normalized) return false;
    return normalized.includes("Creator / Upload Agreement")
        || normalized.startsWith("You must accept the current Creator / Upload Agreement");
}