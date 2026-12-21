import {
    CREATOR_SIGNUP_KICKER,
    CREATOR_SIGNUP_STEPS,
    CREATOR_SIGNUP_STEPS_TITLE,
    CREATOR_SIGNUP_SUBTITLE,
    CREATOR_SIGNUP_TITLE,
} from "@/lib/public-signup-audience";
import "./mdb-creator-signup.css";

/** Short heading shown above the creator type choices on the JOIN THE BETA signup form. */
export function CreatorSignupIntro() {
    return (
        <div className="mdb-creator-signup-intro" data-creator-signup-intro="true">
            <span className="mdb-creator-signup-kicker">{CREATOR_SIGNUP_KICKER}</span>
            <h1 className="mdb-creator-signup-title">{CREATOR_SIGNUP_TITLE}</h1>
            <p className="mdb-creator-signup-subtitle">{CREATOR_SIGNUP_SUBTITLE}</p>
        </div>
    );
}

/** Beta onboarding steps, shown below the creator signup form. */
export function CreatorSignupSteps() {
    return (
        <section className="mdb-creator-signup-steps-panel" data-creator-signup-steps="true" aria-labelledby="mdb-creator-signup-steps-title">
            <h2 id="mdb-creator-signup-steps-title" className="mdb-creator-signup-steps-title">{CREATOR_SIGNUP_STEPS_TITLE}</h2>
            <ol className="mdb-creator-signup-steps">
                {CREATOR_SIGNUP_STEPS.map((step, index) => (
                    <li key={step}>
                        <span className="mdb-creator-signup-step-number" aria-hidden>{index + 1}</span>
                        <span>{step}</span>
                    </li>
                ))}
            </ol>
        </section>
    );
}
