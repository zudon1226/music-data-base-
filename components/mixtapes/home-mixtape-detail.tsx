"use client";

import { useEffect, useState } from "react";
import { Play, Volume2, X } from "lucide-react";
import {
    HOME_MIXTAPE_DETAIL_EMPTY,
    loadHomeMixtapeDetail,
    requestHomeMixtapeTrackPlayback,
    type HomeMixtapeDetail as HomeMixtapeDetailData,
    type HomeMixtapeFetcher,
} from "@/lib/home-mixtape-playback";
import { homeMixtapeCoverUrl } from "@/lib/home-mixtape-discovery";
import type { MixtapePlaybackSong } from "@/lib/mixtape-playback-client";
import type { Mixtape, MixtapeTrack } from "@/lib/mixtape-types";

type HomeMixtapeDetailProps = {
    panelId: string;
    mixtape: Mixtape;
    userId: string;
    fetcher: HomeMixtapeFetcher;
    fallbackCover: string;
    activeSongId?: string;
    onPlay: (song: MixtapePlaybackSong) => void;
    onClose: () => void;
};

function formatTrackDuration(seconds: number | null) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    if (!total) return "";
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const rest = String(total % 60).padStart(2, "0");
    return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

/** Render with `key={mixtape.id}` so each mixtape starts from a fresh loading state. */
export function HomeMixtapeDetail({
    panelId,
    mixtape,
    userId,
    fetcher,
    fallbackCover,
    activeSongId,
    onPlay,
    onClose,
}: HomeMixtapeDetailProps) {
    const [detail, setDetail] = useState<HomeMixtapeDetailData | null>(null);
    const [pendingTrackId, setPendingTrackId] = useState("");
    const [playError, setPlayError] = useState("");

    useEffect(() => {
        let cancelled = false;
        void loadHomeMixtapeDetail(fetcher, mixtape.id).then((result) => {
            if (!cancelled) setDetail(result);
        });
        return () => {
            cancelled = true;
        };
    }, [fetcher, mixtape.id]);

    async function playTrack(track: MixtapeTrack) {
        if (pendingTrackId) return;
        setPendingTrackId(track.id);
        setPlayError("");
        const result = await requestHomeMixtapeTrackPlayback(fetcher, { userId, track });
        setPendingTrackId("");
        if (result.ok) onPlay(result.song);
        else setPlayError(result.error);
    }

    const shown = detail?.mixtape || mixtape;
    const cover = homeMixtapeCoverUrl(shown) || fallbackCover;
    const meta = [shown.categoryLabel, shown.genre].filter(Boolean).join(" · ");
    const tracks = detail?.tracks || [];

    return (<section id={panelId} className="home-mixtape-detail" aria-label={`${shown.title} mixtape`} data-home-mixtape-detail={mixtape.id}>
        <header className="home-mixtape-detail-head">
          {/* eslint-disable-next-line @next/next/no-img-element -- creator cover URLs are arbitrary https hosts */}
          <img src={cover} alt="" loading="lazy"/>
          <div>
            <h4>{shown.title}</h4>
            {shown.creatorName ? <p>{shown.creatorName}</p> : null}
            <small>{[meta || "Mixtape", shown.explicitContent ? "Explicit" : ""].filter(Boolean).join(" · ")}</small>
          </div>
          <button type="button" className="home-mixtape-detail-close" onClick={onClose} aria-label={`Close ${shown.title}`}>
            <X size={18} aria-hidden="true"/>
          </button>
        </header>
        {shown.description ? <p className="home-mixtape-detail-description">{shown.description}</p> : null}
        {!detail ? (<p className="empty-state" data-home-mixtape-detail-loading="true">Loading tracks…</p>) : detail.error ? (<p className="empty-state" role="alert" data-home-mixtape-detail-error="true">{detail.error}</p>) : tracks.length === 0 ? (<p className="empty-state" data-home-mixtape-detail-empty="true">{HOME_MIXTAPE_DETAIL_EMPTY}</p>) : (<ol className="home-mixtape-tracks">
            {tracks.map((track) => {
                const active = activeSongId === track.id;
                const pending = pendingTrackId === track.id;
                return (<li key={track.id}>
                  <button type="button" className="home-mixtape-track" data-home-mixtape-track={track.id} data-active={active ? "true" : undefined} aria-pressed={active} aria-label={`Play ${track.title}`} disabled={Boolean(pendingTrackId) && !pending} onClick={() => void playTrack(track)}>
                    <span className="home-mixtape-track-icon" aria-hidden="true">{active ? <Volume2 size={16}/> : <Play size={16}/>}</span>
                    <span className="home-mixtape-track-title">{track.position}. {track.title}</span>
                    <span className="home-mixtape-track-time">{pending ? "Loading…" : formatTrackDuration(track.durationSeconds)}</span>
                  </button>
                </li>);
            })}
          </ol>)}
        {playError ? <p className="home-mixtape-detail-error" role="alert">{playError}</p> : null}
      </section>);
}
