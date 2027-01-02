"use client";

import {
    uploadModesForStudio,
    type CreatorStudioKind,
    type CreatorStudioUploadMode,
} from "@/lib/creator-studio";
import { ArrowLeft } from "lucide-react";
import { useTranslation } from "@/lib/i18n/provider";

type CreatorStudioUploadChromeProps = {
    studio: CreatorStudioKind;
    canArtistStudio: boolean;
    canProducerStudio: boolean;
    /** Creator-capable accounts (artist/producer/admin) may open Podcast Studio. */
    canPodcastStudio?: boolean;
    activeMode: CreatorStudioUploadMode;
    brandLogo: string;
    onStudioChange: (studio: CreatorStudioKind) => void;
    onSelectMode: (mode: CreatorStudioUploadMode) => void;
    /** Opens the existing PodcastStudioWorkspace (does not replace Artist/Producer upload modes). */
    onOpenPodcastStudio?: () => void;
    canMixtapeStudio?: boolean;
    canDjStudio?: boolean;
    /** Mobile-only exit control rendered above the Creator Upload card. */
    onBack?: () => void;
};

export function CreatorStudioUploadChrome({
    studio,
    canArtistStudio,
    canProducerStudio,
    canPodcastStudio = false,
    activeMode,
    brandLogo,
    onStudioChange,
    onSelectMode,
    onOpenPodcastStudio,
    canMixtapeStudio = false,
    canDjStudio = false,
    onBack,
}: CreatorStudioUploadChromeProps) {
    const { t } = useTranslation();
    const modes = uploadModesForStudio(studio);
    const title = studio === "producer" ? t("upload.producerStudio") : t("upload.artistStudio");
    const subtitle = studio === "producer"
        ? t("upload.producerStudioSubtitle")
        : t("upload.artistStudioSubtitle");
    const showStudioSwitcher = canArtistStudio || canProducerStudio || (canPodcastStudio && Boolean(onOpenPodcastStudio));

    return (
        <>
            <style>{`
                .studio-mobile-back-btn {
                    display: none;
                }
                .mixtape-upload-entry {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 8px;
                    margin: 8px 0 12px;
                }
                .mixtape-upload-entry a {
                    min-height: 44px;
                    padding: 0 12px;
                    display: inline-flex;
                    align-items: center;
                    border-radius: 8px;
                    border: 1px solid var(--mdb-border-green);
                    text-decoration: none;
                    color: var(--mdb-green-secondary);
                    font-weight: 700;
                    font-size: 13px;
                }
                @media (max-width: 820px) {
                    .studio-mobile-back-btn {
                        display: inline-flex !important;
                        align-items: center;
                        justify-content: center;
                        gap: 6px;
                        width: fit-content;
                        max-width: 100%;
                        min-height: 36px;
                        height: 36px;
                        margin: 0 0 8px;
                        padding: 0 12px;
                        border-radius: 8px;
                        border: 1px solid var(--mdb-border-green);
                        background: var(--mdb-surface-raised);
                        color: var(--mdb-green-secondary);
                        font-size: 13px;
                        font-weight: 800;
                        box-sizing: border-box;
                        position: static;
                    }
                }
            `}</style>
            {studio === "producer" && onBack ? (
                <button
                    type="button"
                    className="studio-mobile-back-btn"
                    onClick={onBack}
                    title="Back"
                    aria-label="Back"
                >
                    <ArrowLeft size={16} aria-hidden="true" />
                    Back
                </button>
            ) : null}
            <header className="creator-studio-chrome" data-creator-studio={studio}>
                <div className="creator-studio-chrome-brand">
                    <img src={brandLogo} alt="" width={56} height={56} />
                    <div>
                        <p className="creator-studio-kicker">{t("upload.studioKicker")}</p>
                        <h2>{title}</h2>
                        <p className="creator-studio-subtitle">{subtitle}</p>
                    </div>
                </div>

                {showStudioSwitcher ? (
                    <div className="creator-studio-switcher" role="group" aria-label={t("upload.switchStudio")}>
                        {canArtistStudio ? (
                            <button
                                type="button"
                                className={studio === "artist" ? "active" : ""}
                                aria-pressed={studio === "artist"}
                                onClick={() => onStudioChange("artist")}
                            >
                                {t("upload.artistStudio")}
                            </button>
                        ) : null}
                        {canProducerStudio ? (
                            <button
                                type="button"
                                className={studio === "producer" ? "active" : ""}
                                aria-pressed={studio === "producer"}
                                onClick={() => onStudioChange("producer")}
                            >
                                {t("upload.producerStudio")}
                            </button>
                        ) : null}
                        {canPodcastStudio && onOpenPodcastStudio ? (
                            <button
                                type="button"
                                className=""
                                aria-pressed={false}
                                onClick={onOpenPodcastStudio}
                            >
                                {t("upload.podcastStudio")}
                            </button>
                        ) : null}
                    </div>
                ) : null}

                {canMixtapeStudio ? (
                    <div className="mixtape-upload-entry" data-upload-mixtape-entry="true">
                        <a href="/mixtape-studio" data-upload-mixtape-artist="true">Upload Artist Mixtape</a>
                        {canDjStudio ? (
                            <a href="/dj-studio" data-upload-mixtape-dj="true">Upload DJ / Sound System Mixtape</a>
                        ) : null}
                    </div>
                ) : null}

                <div className="upload-mode-tabs" role="tablist" aria-label={title}>
                    {modes.map((entry) => (
                        <button
                            key={entry.mode}
                            type="button"
                            role="tab"
                            aria-selected={activeMode === entry.mode}
                            className={activeMode === entry.mode ? "active" : ""}
                            onClick={() => onSelectMode(entry.mode)}
                        >
                            {t(entry.labelKey)}
                        </button>
                    ))}
                </div>
            </header>
        </>
    );
}
