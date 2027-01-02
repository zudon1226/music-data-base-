"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
    createMixtapeDraft,
    patchMixtape,
    runMixtapeFingerprintScan,
    saveTracklistSegments,
    type MixtapeStudioFetcher,
    type TracklistSegment,
} from "@/lib/mixtape-studio-api";
import type { MixtapeKind } from "@/lib/mixtape-types";
import { prepareMixtapeUpload, uploadFileToSignedUrl } from "@/lib/mixtape-upload-client";
import { createDesktopSupabaseAuthClient } from "@/lib/supabase-auth-client";

type MixtapeStudioProps = {
    mixtapeKind: MixtapeKind;
    title: string;
    subtitle: string;
};

const EMPTY_SEGMENT: TracklistSegment = {
    position: 1,
    startMs: 0,
    endMs: null,
    segmentTitle: "",
    featuredArtistName: "",
    isrc: "",
    recordingRightsHolderRef: "",
    compositionRightsHolderRef: "",
    claimStatus: "unreviewed",
};

export function MixtapeStudio({ mixtapeKind, title, subtitle }: MixtapeStudioProps) {
    const [userId, setUserId] = useState("");
    const [accessToken, setAccessToken] = useState("");
    const [authReady, setAuthReady] = useState(false);
    const [mixtapeId, setMixtapeId] = useState("");
    const [formTitle, setFormTitle] = useState("");
    const [description, setDescription] = useState("");
    const [genre, setGenre] = useState("");
    const [djDisplayName, setDjDisplayName] = useState("");
    const [selectorDisplayName, setSelectorDisplayName] = useState("");
    const [soundSystemName, setSoundSystemName] = useState("");
    const [eventName, setEventName] = useState("");
    const [segments, setSegments] = useState<TracklistSegment[]>([{ ...EMPTY_SEGMENT }]);
    const [statusMessage, setStatusMessage] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [copyrightReviewStatus, setCopyrightReviewStatus] = useState("");
    const [uploadProgress, setUploadProgress] = useState(0);
    const [uploadAbort, setUploadAbort] = useState<AbortController | null>(null);

    const fetcher = useCallback<MixtapeStudioFetcher>((input, init) => fetch(input, init), []);

    useEffect(() => {
        let cancelled = false;
        const client = createDesktopSupabaseAuthClient();
        void client.auth.getSession().then(({ data }) => {
            if (cancelled) return;
            const session = data.session;
            setUserId(session?.user?.id || "");
            setAccessToken(session?.access_token || "");
            setAuthReady(true);
        });
        return () => {
            cancelled = true;
        };
    }, []);

    const isDjKind = mixtapeKind === "dj_continuous";
    const draftLegalNote = useMemo(() => (
        isDjKind
            ? "DJ / Sound System mixes stay in draft until copyright review is cleared. No paid fingerprint vendors are invoked (mock scan only)."
            : "Artist multitrack mixtapes use per-track uploads and producer credits. Public DJ-style continuous mixes require separate rights."
    ), [isDjKind]);

    async function handleCreateDraft() {
        if (!userId || !accessToken) {
            setError("Sign in on the main app, then return here.");
            return;
        }
        if (!formTitle.trim()) {
            setError("Title is required.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            const mixtape = await createMixtapeDraft(fetcher, {
                userId,
                accessToken,
                mixtapeKind,
                title: formTitle.trim(),
                description,
                genre,
                djDisplayName,
                selectorDisplayName,
                soundSystemName,
                eventName,
            });
            setMixtapeId(mixtape.id);
            setCopyrightReviewStatus(mixtape.copyrightReviewStatus || "");
            setStatusMessage(`Draft saved (${mixtape.id.slice(0, 8)}…).`);
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not create draft.");
        }
        finally {
            setBusy(false);
        }
    }

    async function handleSaveMetadata() {
        if (!mixtapeId) {
            setError("Create a draft first.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            const mixtape = await patchMixtape(fetcher, {
                mixtapeId,
                userId,
                accessToken,
                patch: {
                    title: formTitle,
                    description,
                    genre,
                    djDisplayName,
                    selectorDisplayName,
                    soundSystemName,
                    eventName,
                },
            });
            if (mixtape?.copyrightReviewStatus) setCopyrightReviewStatus(mixtape.copyrightReviewStatus);
            setStatusMessage("Metadata updated.");
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not save metadata.");
        }
        finally {
            setBusy(false);
        }
    }

    async function handleSaveTracklist() {
        if (!mixtapeId) {
            setError("Create a draft first.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            const saved = await saveTracklistSegments(fetcher, {
                mixtapeId,
                userId,
                accessToken,
                segments,
            });
            setSegments(saved.length ? saved : [{ ...EMPTY_SEGMENT }]);
            setStatusMessage("Tracklist saved.");
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not save tracklist.");
        }
        finally {
            setBusy(false);
        }
    }

    async function handleMockFingerprint() {
        if (!mixtapeId) {
            setError("Create a draft first.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            await runMixtapeFingerprintScan(fetcher, {
                mixtapeId,
                userId,
                accessToken,
                durationMs: 180_000,
            });
            setCopyrightReviewStatus("pending");
            setStatusMessage("Mock fingerprint scan completed. Await copyright review before publishing.");
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Fingerprint scan failed.");
        }
        finally {
            setBusy(false);
        }
    }

    async function handleRequestPublish() {
        if (!mixtapeId) {
            setError("Create a draft first.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            await patchMixtape(fetcher, {
                mixtapeId,
                userId,
                accessToken,
                patch: { status: "published" },
            });
            setStatusMessage("Mixtape published.");
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : "Publish blocked (rights or review).");
        }
        finally {
            setBusy(false);
        }
    }

    function updateSegment(index: number, patch: Partial<TracklistSegment>) {
        setSegments((current) => current.map((row, i) => (i === index ? { ...row, ...patch, position: i + 1 } : row)));
    }

    function addSegment() {
        setSegments((current) => [...current, { ...EMPTY_SEGMENT, position: current.length + 1 }]);
    }

    async function handleMediaUpload(
        file: File,
        kind: "prepare-track" | "prepare-continuous" | "prepare-cover",
        position = 1,
    ) {
        if (!mixtapeId || !userId || !accessToken) return;
        const controller = new AbortController();
        setUploadAbort(controller);
        setBusy(true);
        setUploadProgress(0);
        setError("");
        try {
            const prepared = await prepareMixtapeUpload(fetcher, {
                mixtapeId,
                userId,
                accessToken,
                action: kind,
                fileName: file.name,
                contentType: file.type || "application/octet-stream",
                fileSize: file.size,
            }, controller.signal);
            const supabase = createDesktopSupabaseAuthClient();
            await supabase.storage.from(prepared.bucket).uploadToSignedUrl(
                prepared.storagePath,
                prepared.token,
                file,
                { contentType: prepared.contentType, upsert: false },
            );
            setUploadProgress(1);
            const saveAction = kind === "prepare-cover"
                ? "save-cover"
                : kind === "prepare-continuous"
                    ? "save-continuous"
                    : "save-track";
            const saveBody: Record<string, unknown> = {
                userId,
                accessToken,
                action: saveAction,
                storagePath: prepared.storagePath,
                fileName: file.name,
                contentType: prepared.contentType,
                fileSize: file.size,
            };
            if (saveAction === "save-track") {
                saveBody.title = file.name.replace(/\.[^.]+$/, "");
                saveBody.position = position;
                saveBody.status = "draft";
            }
            if (saveAction === "save-cover") {
                saveBody.coverImageUrl = prepared.publicUrl || "";
            }
            const saveResponse = await fetcher(`/api/mixtapes/${mixtapeId}/uploads`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(saveBody),
                signal: controller.signal,
            });
            const savePayload = await saveResponse.json().catch(() => ({})) as { error?: string };
            if (!saveResponse.ok) throw new Error(savePayload.error || "Could not save uploaded media.");
            setStatusMessage(kind === "prepare-cover" ? "Cover uploaded." : "Audio uploaded to private storage.");
        }
        catch (cause) {
            if (cause instanceof DOMException && cause.name === "AbortError") {
                setStatusMessage("Upload cancelled.");
            }
            else {
                setError(cause instanceof Error ? cause.message : "Upload failed.");
            }
        }
        finally {
            setBusy(false);
            setUploadAbort(null);
            setUploadProgress(0);
        }
    }

    if (!authReady) {
        return <p className="mixtape-studio-loading">Loading session…</p>;
    }

    if (!userId) {
        return (
            <section className="mixtape-studio-card" data-mixtape-studio={mixtapeKind}>
                <h1>{title}</h1>
                <p>{subtitle}</p>
                <p>Sign in at <Link href="/">Music Data Base</Link>, then reopen this studio.</p>
            </section>
        );
    }

    return (
        <section className="mixtape-studio-shell" data-mixtape-studio={mixtapeKind} data-mixtape-studio-id={mixtapeId || "new"}>
            <header className="mixtape-studio-header">
                <div>
                    <p className="mixtape-studio-kicker">Mixtape Studio</p>
                    <h1>{title}</h1>
                    <p>{subtitle}</p>
                    <p className="mixtape-studio-legal">{draftLegalNote}</p>
                </div>
                <Link href="/" className="mixtape-studio-back">← Back to app</Link>
            </header>

            <form className="mixtape-studio-card" onSubmit={(event) => event.preventDefault()}>
                <h2>Metadata</h2>
                <label>
                    Title
                    <input value={formTitle} onChange={(event) => setFormTitle(event.target.value)} maxLength={160} required />
                </label>
                <label>
                    Description
                    <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} />
                </label>
                <label>
                    Genre
                    <input value={genre} onChange={(event) => setGenre(event.target.value)} />
                </label>
                {isDjKind ? (
                    <>
                        <label>
                            DJ name
                            <input value={djDisplayName} onChange={(event) => setDjDisplayName(event.target.value)} />
                        </label>
                        <label>
                            Selector
                            <input value={selectorDisplayName} onChange={(event) => setSelectorDisplayName(event.target.value)} />
                        </label>
                        <label>
                            Sound system
                            <input value={soundSystemName} onChange={(event) => setSoundSystemName(event.target.value)} />
                        </label>
                        <label>
                            Event
                            <input value={eventName} onChange={(event) => setEventName(event.target.value)} />
                        </label>
                    </>
                ) : null}
                <div className="mixtape-studio-actions">
                    {!mixtapeId ? (
                        <button type="button" disabled={busy} onClick={() => void handleCreateDraft()} data-mixtape-action="create-draft">
                            Create draft
                        </button>
                    ) : (
                        <button type="button" disabled={busy} onClick={() => void handleSaveMetadata()} data-mixtape-action="save-metadata">
                            Save metadata
                        </button>
                    )}
                </div>
            </form>

            <div className="mixtape-studio-card" data-mixtape-media-upload="true">
                <h2>Media uploads</h2>
                <p>Private storage with signed URLs. Uncleared DJ mixes are not publicly listable.</p>
                <label>
                    Cover artwork
                    <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={!mixtapeId || busy}
                        onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (file) void handleMediaUpload(file, "prepare-cover");
                        }}
                    />
                </label>
                {isDjKind ? (
                    <label>
                        Continuous mix (single file)
                        <input
                            type="file"
                            accept="audio/mpeg,audio/mp4,audio/aac"
                            disabled={!mixtapeId || busy}
                            onChange={(event) => {
                                const file = event.target.files?.[0];
                                if (file) void handleMediaUpload(file, "prepare-continuous");
                            }}
                        />
                    </label>
                ) : (
                    <label>
                        Mixtape track audio
                        <input
                            type="file"
                            accept="audio/mpeg,audio/mp4,audio/aac"
                            multiple
                            disabled={!mixtapeId || busy}
                            onChange={(event) => {
                                const files = [...(event.target.files || [])];
                                files.forEach((file, index) => {
                                    void handleMediaUpload(file, "prepare-track", index + 1);
                                });
                            }}
                        />
                    </label>
                )}
                {uploadProgress > 0 ? (
                    <progress max={1} value={uploadProgress} data-mixtape-upload-progress="true" />
                ) : null}
                {uploadAbort ? (
                    <button type="button" onClick={() => uploadAbort.abort()} data-mixtape-upload-cancel="true">
                        Cancel upload
                    </button>
                ) : null}
            </div>

            <div className="mixtape-studio-card">
                <h2>Tracklist segments</h2>
                <p>Timestamped entries for third-party recordings (recording vs composition rights kept separate).</p>
                <ul className="mixtape-tracklist-editor">
                    {segments.map((segment, index) => (
                        <li key={`segment-${index}`}>
                            <input
                                type="number"
                                min={0}
                                value={segment.startMs}
                                onChange={(event) => updateSegment(index, { startMs: Number(event.target.value) || 0 })}
                                placeholder="Start ms"
                            />
                            <input
                                type="number"
                                min={0}
                                value={segment.endMs ?? ""}
                                onChange={(event) => updateSegment(index, {
                                    endMs: event.target.value === "" ? null : Number(event.target.value) || 0,
                                })}
                                placeholder="End ms"
                            />
                            <input
                                value={segment.segmentTitle}
                                onChange={(event) => updateSegment(index, { segmentTitle: event.target.value })}
                                placeholder="Track title"
                            />
                            <input
                                value={segment.featuredArtistName}
                                onChange={(event) => updateSegment(index, { featuredArtistName: event.target.value })}
                                placeholder="Featured artist"
                            />
                            <input
                                value={segment.isrc}
                                onChange={(event) => updateSegment(index, { isrc: event.target.value })}
                                placeholder="ISRC"
                            />
                        </li>
                    ))}
                </ul>
                <div className="mixtape-studio-actions">
                    <button type="button" onClick={addSegment} disabled={!mixtapeId || busy}>Add segment</button>
                    <button type="button" onClick={() => void handleSaveTracklist()} disabled={!mixtapeId || busy} data-mixtape-action="save-tracklist">
                        Save tracklist
                    </button>
                </div>
            </div>

            <div className="mixtape-studio-card">
                <h2>Copyright review</h2>
                <p>Status: <strong data-copyright-review-status={copyrightReviewStatus || "unset"}>{copyrightReviewStatus || "not started"}</strong></p>
                <div className="mixtape-studio-actions">
                    <button type="button" disabled={!mixtapeId || busy} onClick={() => void handleMockFingerprint()} data-mixtape-action="mock-fingerprint">
                        Run mock fingerprint scan
                    </button>
                    <button type="button" disabled={!mixtapeId || busy} onClick={() => void handleRequestPublish()} data-mixtape-action="request-publish">
                        Request publish
                    </button>
                </div>
            </div>

            {statusMessage ? <p className="mixtape-studio-status" role="status">{statusMessage}</p> : null}
            {error ? <p className="mixtape-studio-error" role="alert">{error}</p> : null}

            <style>{`
                .mixtape-studio-shell { max-width: 960px; margin: 0 auto; padding: 24px 16px 80px; color: var(--mdb-text-primary, #f4fff4); }
                .mixtape-studio-header { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 20px; }
                .mixtape-studio-kicker { font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; opacity: 0.8; }
                .mixtape-studio-legal { font-size: 13px; opacity: 0.85; max-width: 52ch; }
                .mixtape-studio-back { align-self: flex-start; text-decoration: none; color: var(--mdb-green-secondary, #9cf19c); }
                .mixtape-studio-card { background: var(--mdb-surface-raised, #102210); border: 1px solid var(--mdb-border-green, #2d5a2d); border-radius: 12px; padding: 16px; margin-bottom: 16px; }
                .mixtape-studio-card label { display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; font-size: 14px; }
                .mixtape-studio-card input, .mixtape-studio-card textarea { padding: 10px; border-radius: 8px; border: 1px solid #3a6b3a; background: #0a160a; color: inherit; }
                .mixtape-studio-actions { display: flex; flex-wrap: wrap; gap: 8px; }
                .mixtape-studio-actions button { min-height: 44px; padding: 0 14px; border-radius: 8px; border: 1px solid var(--mdb-border-green, #2d5a2d); background: #163516; color: inherit; font-weight: 700; cursor: pointer; }
                .mixtape-tracklist-editor { list-style: none; padding: 0; margin: 0 0 12px; display: grid; gap: 8px; }
                .mixtape-tracklist-editor li { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 6px; }
                .mixtape-studio-status { color: #9cf19c; }
                .mixtape-studio-error { color: #ffb4b4; }
            `}</style>
        </section>
    );
}