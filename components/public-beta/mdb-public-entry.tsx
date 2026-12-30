"use client";

import { useCallback, useEffect, useId, useState, type ComponentType } from "react";
import Image from "next/image";
import Link from "next/link";
import {
    BellRing,
    Clapperboard,
    Disc3,
    Download,
    Headphones,
    Heart,
    History,
    ListMusic,
    ListOrdered,
    LogIn,
    Menu,
    Mic,
    Music,
    Play,
    Podcast,
    Scissors,
    Store,
    Upload,
    Video,
    WandSparkles,
    X,
    type LucideProps,
} from "lucide-react";
import {
    PUBLIC_LANDING_ACTIVITIES,
    PUBLIC_LANDING_BECOME_CREATOR_LABEL,
    PUBLIC_LANDING_FEATURES,
    PUBLIC_LANDING_LEGAL_LINKS,
    PUBLIC_LANDING_SLOGAN,
    PUBLIC_LANDING_TAGLINE,
    type PublicLandingFeatureId,
} from "@/lib/public-landing";
import "./mdb-public-entry.css";

const BRAND_LOGO = "/music-data-base-logo.png";

const FEATURE_ICONS: Record<PublicLandingFeatureId, ComponentType<LucideProps>> = {
    "music-streaming": Music,
    "video-library": Clapperboard,
    podcasts: Podcast,
    "ringtone-marketplace": Store,
    "ringtone-creator": Scissors,
    downloads: Download,
    playlists: ListMusic,
    "recently-played": History,
    favorites: Heart,
    mixtapes: Disc3,
    queue: ListOrdered,
};

const ACTIVITY_ICONS: Record<(typeof PUBLIC_LANDING_ACTIVITIES)[number], ComponentType<LucideProps>> = {
    "Stream Music": Headphones,
    "Watch Videos": Video,
    "Listen to Podcasts": Mic,
    "Get Ringtones": BellRing,
    "Create Ringtones": WandSparkles,
    "Upload Content": Upload,
    "Build Playlists": ListMusic,
};

const MDB_UNIVERSE_HERO_GIF = "/images/mdb-universe-hero.gif";
const MDB_UNIVERSE_HERO_WEBP = "/images/mdb-universe-hero.webp";
const MDB_UNIVERSE_HERO_SIZE = 414;

const WAVEFORM_BARS = [18, 34, 52, 28, 64, 40, 76, 48, 30, 58, 82, 44, 66, 36, 54, 24, 70, 42, 60, 32, 50, 20];
/** Bars hidden behind the central play button are left out so no slivers show around it. */
const WAVEFORM_PLAY_GAP = new Set([9, 10, 11, 12]);

const SECTION_LINKS = [
    { id: "mdb-landing-features", label: "Features" },
    { id: "mdb-landing-join", label: "Join MDB" },
    { id: "mdb-landing-activities", label: "What You Can Do" },
    { id: "mdb-landing-legal", label: "Policies" },
] as const;

/** Owner MDB Universe artwork (GIF). Lettering is baked in and stationary; only globe/soundwaves/background animate. */
function MdbUniverseHeroArt() {
    return (
        <picture className="mdb-landing-universe-hero-wrap">
            <source
                media="(prefers-reduced-motion: reduce)"
                srcSet={MDB_UNIVERSE_HERO_WEBP}
                type="image/webp"
            />
            <img
                className="mdb-landing-universe-hero"
                src={MDB_UNIVERSE_HERO_GIF}
                alt="Music Data Base — MDB with globe and soundwaves"
                width={MDB_UNIVERSE_HERO_SIZE}
                height={MDB_UNIVERSE_HERO_SIZE}
                decoding="async"
                fetchPriority="high"
            />
        </picture>
    );
}

type MdbPublicEntryHubProps = {
    onListenerSignup: () => void;
    onCreatorSignup: () => void;
    onLogin: () => void;
    onFeature: (featureId: PublicLandingFeatureId) => void;
};

function scrollToSection(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export function MdbPublicEntryHub({ onListenerSignup, onCreatorSignup, onLogin, onFeature }: MdbPublicEntryHubProps) {
    const [menuOpen, setMenuOpen] = useState(false);
    const menuId = useId();

    useEffect(() => {
        if (!menuOpen) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") setMenuOpen(false);
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [menuOpen]);

    const goToSection = useCallback((id: string) => {
        setMenuOpen(false);
        scrollToSection(id);
    }, []);

    const login = useCallback(() => {
        setMenuOpen(false);
        onLogin();
    }, [onLogin]);

    const listenerSignup = useCallback(() => {
        setMenuOpen(false);
        onListenerSignup();
    }, [onListenerSignup]);

    const creatorSignup = useCallback(() => {
        setMenuOpen(false);
        onCreatorSignup();
    }, [onCreatorSignup]);

    return (
        <main className="mdb-landing" data-public-landing="true">
            <header className="mdb-landing-header">
                <div className="mdb-landing-header-inner">
                    <button
                        type="button"
                        className="mdb-landing-menu-toggle"
                        aria-label={menuOpen ? "Close menu" : "Open menu"}
                        aria-expanded={menuOpen}
                        aria-controls={menuId}
                        onClick={() => setMenuOpen((open) => !open)}
                    >
                        {menuOpen ? <X size={22} aria-hidden /> : <Menu size={22} aria-hidden />}
                    </button>

                    <div className="mdb-landing-brand">
                        <Image src={BRAND_LOGO} alt="Music Data Base logo" width={44} height={44} sizes="44px" priority />
                        <span className="mdb-landing-brand-text">
                            <strong>MUSIC DATA BASE</strong>
                            <small>{PUBLIC_LANDING_TAGLINE}</small>
                        </span>
                    </div>

                    <div className="mdb-landing-header-actions">
                        <button
                            type="button"
                            className="mdb-landing-btn mdb-landing-btn--gold mdb-landing-header-creator"
                            data-landing-creator-cta="header"
                            onClick={creatorSignup}
                        >
                            <Mic size={16} aria-hidden />
                            <span className="mdb-landing-header-creator-label">{PUBLIC_LANDING_BECOME_CREATOR_LABEL}</span>
                        </button>
                        <button type="button" className="mdb-landing-btn mdb-landing-btn--outline mdb-landing-header-login" onClick={login}>
                            <LogIn size={16} aria-hidden /> Log In
                        </button>
                    </div>
                </div>

                <nav
                    id={menuId}
                    className={`mdb-landing-menu${menuOpen ? " is-open" : ""}`}
                    aria-label="Homepage menu"
                    hidden={!menuOpen}
                >
                    <button type="button" className="mdb-landing-menu-creator" data-landing-creator-cta="menu" onClick={creatorSignup}>
                        {PUBLIC_LANDING_BECOME_CREATOR_LABEL}
                    </button>
                    {SECTION_LINKS.map((link) => (
                        <button key={link.id} type="button" onClick={() => goToSection(link.id)}>
                            {link.label}
                        </button>
                    ))}
                    <button type="button" onClick={listenerSignup}>Listener Sign Up</button>
                    <button type="button" onClick={creatorSignup}>Join the Creator Beta</button>
                    <button type="button" onClick={login}>Log In</button>
                </nav>
            </header>

            <section className="mdb-landing-hero" aria-label="Music Data Base">
                <div className="mdb-landing-hero-glow" aria-hidden />
                <div className="mdb-landing-hero-stage">
                    <MdbUniverseHeroArt />
                </div>
                <div className="mdb-landing-hero-player">
                    <svg className="mdb-landing-waveform" viewBox="0 0 220 90" preserveAspectRatio="none" aria-hidden focusable="false">
                        {WAVEFORM_BARS.map((height, index) => (WAVEFORM_PLAY_GAP.has(index) ? null : (
                            <rect key={index} x={index * 10 + 2} y={(90 - height) / 2} width="6" height={height} rx="3" />
                        )))}
                    </svg>
                    <button
                        type="button"
                        className="mdb-landing-play"
                        aria-label="Start listening on MDB"
                        onClick={() => onFeature("music-streaming")}
                    >
                        <Play size={30} aria-hidden />
                    </button>
                </div>
                <p className="mdb-landing-slogan">{PUBLIC_LANDING_SLOGAN}</p>
                <button
                    type="button"
                    className="mdb-landing-btn mdb-landing-btn--gold mdb-landing-hero-creator"
                    data-landing-creator-cta="hero"
                    onClick={creatorSignup}
                >
                    <Mic size={18} aria-hidden />
                    {PUBLIC_LANDING_BECOME_CREATOR_LABEL}
                </button>
            </section>

            <section id="mdb-landing-features" className="mdb-landing-section mdb-landing-section--features" aria-labelledby="mdb-landing-features-title">
                <h2 id="mdb-landing-features-title" className="mdb-landing-section-title">Everything on MDB</h2>
                <ul className="mdb-landing-feature-grid">
                    {PUBLIC_LANDING_FEATURES.map((feature) => {
                        const Icon = FEATURE_ICONS[feature.id];
                        return (
                            <li key={feature.id}>
                                <button
                                    type="button"
                                    className="mdb-landing-feature"
                                    data-landing-feature={feature.id}
                                    aria-describedby={`mdb-landing-feature-${feature.id}`}
                                    onClick={() => onFeature(feature.id)}
                                >
                                    <span className="mdb-landing-icon" aria-hidden><Icon size={26} /></span>
                                    <strong>{feature.title}</strong>
                                    <small id={`mdb-landing-feature-${feature.id}`}>{feature.description}</small>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            </section>

            <section id="mdb-landing-join" className="mdb-landing-join" aria-label="Create an account or log in">
                <article className="mdb-landing-panel" data-landing-signup="listener">
                    <span className="mdb-landing-panel-icon" aria-hidden><Headphones size={26} /></span>
                    <h2>LISTENERS</h2>
                    <p>Discover music, videos, podcasts and ringtones.</p>
                    <button type="button" className="mdb-landing-btn mdb-landing-btn--gold" onClick={onListenerSignup}>
                        SIGN UP
                    </button>
                </article>
                <article className="mdb-landing-panel" data-landing-signup="creator">
                    <span className="mdb-landing-panel-icon" aria-hidden><Mic size={26} /></span>
                    <h2>ARTISTS, PRODUCERS &amp; PODCASTERS</h2>
                    <p>Upload your content and help shape MDB during beta.</p>
                    <button type="button" className="mdb-landing-btn mdb-landing-btn--gold" onClick={onCreatorSignup}>
                        JOIN THE BETA
                    </button>
                </article>
                <p className="mdb-landing-login-line">
                    Already have an account?{" "}
                    <button type="button" className="mdb-landing-inline-login" onClick={login}>
                        Log In
                    </button>
                </p>
            </section>

            <section id="mdb-landing-activities" className="mdb-landing-section" aria-labelledby="mdb-landing-activities-title">
                <h2 id="mdb-landing-activities-title" className="mdb-landing-section-title">What You Can Do on MDB</h2>
                <ul className="mdb-landing-activity-list">
                    {PUBLIC_LANDING_ACTIVITIES.map((activity) => {
                        const Icon = ACTIVITY_ICONS[activity];
                        return (
                            <li key={activity}>
                                <span className="mdb-landing-icon" aria-hidden><Icon size={20} /></span>
                                {activity}
                            </li>
                        );
                    })}
                </ul>
            </section>

            <footer id="mdb-landing-legal" className="mdb-landing-footer">
                <div className="mdb-landing-footer-brand">
                    <Image src={BRAND_LOGO} alt="" width={36} height={36} sizes="36px" />
                    <span>MUSIC DATA BASE</span>
                </div>
                <nav className="mdb-landing-legal" aria-label="Legal policies">
                    {PUBLIC_LANDING_LEGAL_LINKS.map((link) => (
                        <Link key={link.href} href={link.href}>
                            {link.label}
                        </Link>
                    ))}
                </nav>
                <small>© {new Date().getFullYear()} Music Data Base. Paid subscriptions and purchases are not available during the public beta.</small>
            </footer>
        </main>
    );
}
