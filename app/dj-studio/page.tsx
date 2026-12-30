import type { Metadata } from "next";
import { MixtapeStudio } from "@/components/mixtapes/mixtape-studio";

export const metadata: Metadata = {
    title: "DJ Studio",
    description: "Create and manage DJ / Sound System mixtape drafts on Music Data Base.",
};

export default function DjStudioPage() {
    return (
        <MixtapeStudio
            mixtapeKind="dj_continuous"
            title="DJ / Sound System Mixtape"
            subtitle="Upload continuous mixes, timestamp tracklists, and complete copyright review before public release."
        />
    );
}