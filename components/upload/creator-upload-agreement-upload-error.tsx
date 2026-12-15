"use client";

import Link from "next/link";
import {
    CREATOR_UPLOAD_AGREEMENT_PUBLIC_PATH,
    isCreatorUploadAgreementRequiredError,
} from "@/lib/creator-upload-agreement-ui";
import { CreatorUploadAgreementAcceptanceControl } from "@/components/legal/creator-upload-agreement-acceptance-control";

type FetchFn = (path: string, init?: RequestInit & { requireAuth?: boolean }) => Promise<Response>;

type Props = {
    message: string;
    userId?: string;
    fetchFn?: FetchFn;
    onOpenAccountSettings?: () => void;
    onAgreementAccepted?: () => void;
};

export function CreatorUploadAgreementUploadError({
    message,
    userId,
    fetchFn,
    onOpenAccountSettings,
    onAgreementAccepted,
}: Props) {
    if (!isCreatorUploadAgreementRequiredError(message)) {
        return <p>{message}</p>;
    }

    return (
        <>
            <p>{message}</p>
            <div className="upload-fix upload-fix-legal" role="group" aria-label="Creator upload agreement next steps">
                <Link
                    className="upload-error-action-link"
                    href={CREATOR_UPLOAD_AGREEMENT_PUBLIC_PATH}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    View Creator / Upload Agreement
                </Link>
                {onOpenAccountSettings ? (
                    <button className="upload-error-action-secondary" type="button" onClick={onOpenAccountSettings}>
                        Open Account Settings
                    </button>
                ) : null}
            </div>
            {userId && fetchFn ? (
                <CreatorUploadAgreementAcceptanceControl
                    userId={userId}
                    fetchFn={fetchFn}
                    compact
                    onAccepted={onAgreementAccepted}
                />
            ) : null}
        </>
    );
}