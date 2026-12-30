import type { Metadata } from "next";
import { MixtapeStudio } from "@/components/mixtapes/mixtape-studio";

export const metadata: Metadata = {
    title: "Artist Mixtape Studio",
    description: "Create artist multitrack mixtapes on Music Data Base.",
};

export default function MixtapeStudioPage() {
    return (
        <MixtapeStudio
            mixtapeKind="artist_multitrack"
            title="Artist Mixtape"
            subtitle="Build multitrack mixtapes with metadata, artwork, and producer credits."
        />
    );
}