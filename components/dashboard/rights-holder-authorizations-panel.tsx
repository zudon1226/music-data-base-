"use client";

import { useCallback, useEffect, useState } from "react";

type RightsHolderAuthorizationsPanelProps = {
    userId: string;
    accessToken: string;
    fetcher: (path: string, init?: RequestInit) => Promise<Response>;
};

export function RightsHolderAuthorizationsPanel({
    userId,
    accessToken,
    fetcher,
}: RightsHolderAuthorizationsPanelProps) {
    const [account, setAccount] = useState<Record<string, unknown> | null>(null);
    const [authorizations, setAuthorizations] = useState<Record<string, unknown>[]>([]);
    const [recordingTitle, setRecordingTitle] = useState("");
    const [isrc, setIsrc] = useState("");
    const [compositionNote, setCompositionNote] = useState("");
    const [authorized, setAuthorized] = useState(true);
    const [error, setError] = useState("");
    const [status, setStatus] = useState("");

    const load = useCallback(async () => {
        if (!userId || !accessToken) return;
        const holder = await fetcher(`/api/rights-holders?userId=${encodeURIComponent(userId)}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
        });
        const holderJson = await holder.json().catch(() => ({})) as { account?: Record<string, unknown> };
        setAccount(holderJson.account || null);
        const authz = await fetcher(`/api/catalog/dj-authorizations?userId=${encodeURIComponent(userId)}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
        });
        const authzJson = await authz.json().catch(() => ({})) as { authorizations?: Record<string, unknown>[] };
        setAuthorizations(authzJson.authorizations || []);
    }, [accessToken, fetcher, userId]);

    useEffect(() => {
        void load();
    }, [load]);

    async function requestVerification() {
        setError("");
        try {
            const response = await fetcher("/api/rights-holders", {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
                body: JSON.stringify({
                    userId,
                    accessToken,
                    organizationName: "Rights-holder verification request",
                    scopeRecording: true,
                    scopeComposition: true,
                }),
            });
            const payload = await response.json().catch(() => ({})) as { error?: string };
            if (!response.ok) throw new Error(payload.error || "Could not request verification.");
            setStatus("Verification requested. Recording scope is required for DJ mix authorization.");
            await load();
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Verification request failed.");
        }
    }

    async function grantAuthorization() {
        setError("");
        try {
            const response = await fetcher("/api/catalog/dj-authorizations", {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
                body: JSON.stringify({
                    userId,
                    accessToken,
                    recordingTitle,
                    isrc,
                    compositionRightsNote: compositionNote,
                    authorizedForDjMix: authorized,
                    territories: [],
                }),
            });
            const payload = await response.json().catch(() => ({})) as { error?: string };
            if (!response.ok) throw new Error(payload.error || "Could not save authorization.");
            setStatus("Recording authorization saved. Composition rights are tracked separately.");
            setRecordingTitle("");
            setIsrc("");
            await load();
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Authorization failed.");
        }
    }

    const verified = String(account?.verification_status || "") === "verified";

    return (
        <section className="rights-holder-panel" data-rights-holder-panel="true">
            <h4>Recording rights &amp; DJ authorization</h4>
            <p>Artist/producer accounts are not treated as proof of copyright. Verified rights-holder scope is required.</p>
            {!account ? (
                <button type="button" onClick={() => void requestVerification()} data-rights-holder-request="true">
                    Request rights-holder verification
                </button>
            ) : (
                <p>Verification: <strong>{String(account.verification_status)}</strong></p>
            )}
            {verified ? (
                <div className="rights-holder-grant-form">
                    <input value={recordingTitle} onChange={(e) => setRecordingTitle(e.target.value)} placeholder="Recording title" />
                    <input value={isrc} onChange={(e) => setIsrc(e.target.value)} placeholder="ISRC" />
                    <textarea value={compositionNote} onChange={(e) => setCompositionNote(e.target.value)} placeholder="Composition rights note (separate from master)" rows={2} />
                    <label>
                        <input type="checkbox" checked={authorized} onChange={(e) => setAuthorized(e.target.checked)} />
                        Authorize eligible DJ mixtape use
                    </label>
                    <button type="button" onClick={() => void grantAuthorization()} data-dj-auth-grant="true">Save authorization</button>
                </div>
            ) : null}
            <ul>
                {authorizations.slice(0, 8).map((row) => (
                    <li key={String(row.id)}>
                        {String(row.recording_title || "Recording")} · DJ auth: {String(row.authorized_for_dj_mix)}
                    </li>
                ))}
            </ul>
            {status ? <p role="status">{status}</p> : null}
            {error ? <p role="alert">{error}</p> : null}
        </section>
    );
}