"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
    CREATOR_UPLOAD_AGREEMENT_POLICY_VERSION,
    CREATOR_UPLOAD_AGREEMENT_PUBLIC_PATH,
} from "@/lib/creator-upload-agreement-ui";

type FetchFn = (path: string, init?: RequestInit & { requireAuth?: boolean }) => Promise<Response>;

type Props = {
    userId: string;
    fetchFn: FetchFn;
    compact?: boolean;
    onAccepted?: () => void;
};

export function CreatorUploadAgreementAcceptanceControl({ userId, fetchFn, compact = false, onAccepted }: Props) {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [accepted, setAccepted] = useState(false);
    const [checked, setChecked] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const loadStatus = useCallback(async () => {
        if (!userId) {
            setLoading(false);
            return;
        }
        setLoading(true);
        setError("");
        try {
            const response = await fetchFn(`/api/legal/acceptances?userId=${encodeURIComponent(userId)}`, {
                cache: "no-store",
                requireAuth: true,
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(String(data.error || "Could not load legal acceptances."));
            }
            const rows = Array.isArray(data.acceptances) ? data.acceptances : [];
            const hasCurrent = rows.some(
                (row: { policy_type?: string; policy_version?: string }) =>
                    row.policy_type === "creator_upload"
                    && row.policy_version === CREATOR_UPLOAD_AGREEMENT_POLICY_VERSION,
            );
            setAccepted(hasCurrent);
        }
        catch (loadError) {
            setError(loadError instanceof Error ? loadError.message : "Could not load legal acceptances.");
        }
        finally {
            setLoading(false);
        }
    }, [fetchFn, userId]);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            void loadStatus();
        }, 0);
        return () => window.clearTimeout(timer);
    }, [loadStatus]);

    async function recordAcceptance() {
        if (!userId || !checked || saving) return;
        setSaving(true);
        setError("");
        setSuccess("");
        try {
            const response = await fetchFn("/api/legal/acceptances", {
                method: "POST",
                requireAuth: true,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    userId,
                    acceptances: [
                        {
                            policyType: "creator_upload",
                            policyVersion: CREATOR_UPLOAD_AGREEMENT_POLICY_VERSION,
                        },
                    ],
                }),
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(String(data.error || "Could not record legal acceptance."));
            }
            setAccepted(true);
            setSuccess("Creator / Upload Agreement acceptance recorded. You can retry your upload.");
            onAccepted?.();
        }
        catch (saveError) {
            setError(saveError instanceof Error ? saveError.message : "Could not record legal acceptance.");
        }
        finally {
            setSaving(false);
        }
    }

    if (loading) {
        return <p className="creator-upload-legal-status">Checking Creator / Upload Agreement status…</p>;
    }

    if (accepted) {
        return (
            <p className="creator-upload-legal-status creator-upload-legal-status-ok">
                Current Creator / Upload Agreement ({CREATOR_UPLOAD_AGREEMENT_POLICY_VERSION}) is on file for this account.
            </p>
        );
    }

    return (
        <div className={`creator-upload-legal-accept${compact ? " is-compact" : ""}`}>
            <p className="creator-upload-legal-lead">
                {compact
                    ? "Accept the current agreement below, or open Account Settings to review legal options."
                    : "Record acceptance of the current Creator / Upload Agreement for this account."}
            </p>
            <label className="creator-upload-legal-checkbox">
                <input
                    type="checkbox"
                    checked={checked}
                    onChange={(event) => setChecked(event.target.checked)}
                    disabled={saving}
                />
                <span>
                    I have read and accept the{" "}
                    <Link href={CREATOR_UPLOAD_AGREEMENT_PUBLIC_PATH} target="_blank" rel="noopener noreferrer">
                        Creator / Upload Agreement
                    </Link>{" "}
                    (version {CREATOR_UPLOAD_AGREEMENT_POLICY_VERSION}).
                </span>
            </label>
            <div className="creator-upload-legal-actions">
                <button type="button" onClick={() => void recordAcceptance()} disabled={!checked || saving}>
                    {saving ? "Saving…" : "Accept agreement"}
                </button>
            </div>
            {error ? <p className="creator-upload-legal-error">{error}</p> : null}
            {success ? <p className="creator-upload-legal-success">{success}</p> : null}
        </div>
    );
}