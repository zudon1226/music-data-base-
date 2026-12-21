import {
    CREATOR_SIGNUP_KICKER,
    CREATOR_SIGNUP_STEPS,
    CREATOR_SIGNUP_SUBTITLE,
    CREATOR_SIGNUP_TITLE,
} from "@/lib/public-signup-audience";
import "./mdb-creator-signup.css";

/** Heading and beta onboarding steps shown above the creator (JOIN THE BETA) signup form. */
export function CreatorSignupIntro() {
    return (
        <div className="mdb-creator-signup-intro" data-creator-signup-intro="true">
            <span className="mdb-creator-signup-kicker">{CREATOR_SIGNUP_KICKER}</span>
            <h1 className="mdb-creator-signup-title">{CREATOR_SIGNUP_TITLE}</h1>
            <p className="mdb-creator-signup-roles">Artist · Producer · Artist &amp; Producer · Podcaster</p>
            <p className="mdb-creator-signup-subtitle">{CREATOR_SIGNUP_SUBTITLE}</p>
            <ol className="mdb-creator-signup-steps" aria-label="How creator onboarding works">
                {CREATOR_SIGNUP_STEPS.map((step, index) => (
                    <li key={step}>
                        <span className="mdb-creator-signup-step-number" aria-hidden>{index + 1}</span>
                        <span>{step}</span>
                    </li>
                ))}
            </ol>
        </div>
    );
}
