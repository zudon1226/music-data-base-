"use client";

import Link from "next/link";
import { CreatorUploadAgreementAcceptanceControl } from "@/components/legal/creator-upload-agreement-acceptance-control";
import {
    CREATOR_UPLOAD_AGREEMENT_PUBLIC_PATH,
} from "@/lib/creator-upload-agreement-ui";

type FetchFn = (path: string, init?: RequestInit & { requireAuth?: boolean }) => Promise<Response>;

type Props = {
    userId: string;
    fetchFn: FetchFn;
    onOpenAccountSettings?: () => void;
    onAccepted?: () => void;
};

export function CreatorUploadAgreementSubmitNotice({
    userId,
    fetchFn,
    onOpenAccountSettings,
    onAccepted,
}: Props) {
    return (
        <div className="upload-error upload-agreement-gate" role="alert" aria-live="polite">
            <p>
                Accept the current{" "}
                <Link href={CREATOR_UPLOAD_AGREEMENT_PUBLIC_PATH} target="_blank" rel="noopener noreferrer">
                    Creator / Upload Agreement
                </Link>
                {" "}before saving uploads. You can accept it below or from Account Settings.
            </p>
            <div className="upload-fix upload-fix-legal" role="group" aria-label="Creator upload agreement next steps">
                <Link
                    className="upload-error-action-link"
                    href={CREATOR_UPLOAD_AGREEMENT_PUBLIC_PATH}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    View full agreement
                </Link>
                {onOpenAccountSettings ? (
                    <button className="upload-error-action-secondary" type="button" onClick={onOpenAccountSettings}>
                        Open Account Settings
                    </button>
                ) : null}
            </div>
            <CreatorUploadAgreementAcceptanceControl
                userId={userId}
                fetchFn={fetchFn}
                compact
                onAccepted={onAccepted}
            />
        </div>
    );
}