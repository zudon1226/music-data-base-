/**
 * Resolve login/signup email and password at submit time.
 * Prefer live DOM / FormData over React state — password managers often update
 * the input without syncing controlled state, and stale state must not win.
 */
export type AuthLoginCredentialSources = {
    email: "dom" | "form-data" | "state" | "empty";
    password: "dom" | "form-data" | "state" | "empty";
};

export function resolveAuthLoginCredentials(
    form: HTMLFormElement | null,
    state: { email: string; password: string },
): { email: string; password: string; sources: AuthLoginCredentialSources } {
    const fromStateEmail = String(state.email ?? "").trim();
    const fromStatePassword = String(state.password ?? "");

    let fromDomEmail = "";
    let fromDomPassword = "";
    let fromFormEmail = "";
    let fromFormPassword = "";

    if (form) {
        const emailInput = form.querySelector('input[name="email"]');
        const passwordInput = form.querySelector('input[name="password"]');
        if (emailInput && typeof emailInput === "object" && "value" in emailInput) {
            fromDomEmail = String(emailInput.value ?? "").trim();
        }
        if (passwordInput && typeof passwordInput === "object" && "value" in passwordInput) {
            fromDomPassword = String(passwordInput.value ?? "");
        }
        if (typeof FormData !== "undefined") {
            const formData = new FormData(form);
            fromFormEmail = String(formData.get("email") ?? "").trim();
            fromFormPassword = String(formData.get("password") ?? "");
        }
    }

    const email = fromDomEmail || fromFormEmail || fromStateEmail;
    const password = fromDomPassword || fromFormPassword || fromStatePassword;

    const sources: AuthLoginCredentialSources = {
        email: fromDomEmail
            ? "dom"
            : fromFormEmail
                ? "form-data"
                : fromStateEmail
                    ? "state"
                    : "empty",
        password: fromDomPassword
            ? "dom"
            : fromFormPassword
                ? "form-data"
                : fromStatePassword
                    ? "state"
                    : "empty",
    };

    return { email, password, sources };
}

/** Safe staging diagnostics: lengths and sources only (no credential values). */
export function describeAuthLoginCredentialLengths(
    form: HTMLFormElement | null,
    state: { email: string; password: string },
    resolved: { email: string; password: string; sources: AuthLoginCredentialSources },
) {
    let domEmailLen = 0;
    let domPasswordLen = 0;
    let formEmailLen = 0;
    let formPasswordLen = 0;
    if (form) {
        const emailInput = form.querySelector('input[name="email"]');
        const passwordInput = form.querySelector('input[name="password"]');
        if (emailInput && typeof emailInput === "object" && "value" in emailInput) {
            domEmailLen = String(emailInput.value ?? "").trim().length;
        }
        if (passwordInput && typeof passwordInput === "object" && "value" in passwordInput) {
            domPasswordLen = String(passwordInput.value ?? "").length;
        }
        if (typeof FormData !== "undefined") {
            const formData = new FormData(form);
            formEmailLen = String(formData.get("email") ?? "").trim().length;
            formPasswordLen = String(formData.get("password") ?? "").length;
        }
    }
    const stateEmailLen = String(state.email ?? "").trim().length;
    const statePasswordLen = String(state.password ?? "").length;
    return {
        sources: resolved.sources,
        submitted: { emailLen: resolved.email.length, passwordLen: resolved.password.length },
        state: { emailLen: stateEmailLen, passwordLen: statePasswordLen },
        dom: { emailLen: domEmailLen, passwordLen: domPasswordLen },
        formData: { emailLen: formEmailLen, passwordLen: formPasswordLen },
        stateDiffersFromSubmitted:
            stateEmailLen !== resolved.email.length || statePasswordLen !== resolved.password.length,
    };
}