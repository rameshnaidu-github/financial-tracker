/*
 * The sign-in form on its own, so the landing page and the plain sign-in screen ask in the same
 * words and fail in the same way. It also makes accounts: anyone with the link can create one,
 * and is signed in as soon as it exists.
 */
import { forwardRef, useEffect, useRef, useState } from "react";
import { Api } from "./api";
import { Eye, EyeSlash } from "./ui-icons";

export type AuthMode = "sign-in" | "create";

/** Kept in step with MINIMUM_PASSWORD_LENGTH in server/auth.ts, which is the rule that counts. */
const MINIMUM_PASSWORD_LENGTH = 12;

/** What the panel around the form says, so both places it appears change together. */
export const AUTH_COPY: Record<AuthMode, { heading: string; lead: string }> = {
  "sign-in": { heading: "Sign in", lead: "Use the email your account was made with." },
  create: { heading: "Create account", lead: "Only you will see what you keep here." }
};

export const SignInForm = forwardRef<
  HTMLInputElement,
  {
    onSignedIn: () => void;
    autoFocus?: boolean;
    /** Controlled by the panel when it has to change its heading too; otherwise kept here. */
    mode?: AuthMode;
    onModeChange?: (mode: AuthMode) => void;
  }
>(function SignInForm({ onSignedIn, autoFocus, mode: controlledMode, onModeChange }, emailRef) {
  const [ownMode, setOwnMode] = useState<AuthMode>("sign-in");
  const mode = controlledMode ?? ownMode;
  const creating = mode === "create";

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [passwordShown, setPasswordShown] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const ownEmailRef = useRef<HTMLInputElement>(null);
  const switched = useRef(false);

  // After a switch -- never on first render, where autoFocus decides -- the first field of the new
  // form takes focus, so a keyboard user is not left on a button that has just changed its words.
  useEffect(() => {
    if (!switched.current) return;
    switched.current = false;
    (creating ? nameRef.current : ownEmailRef.current)?.focus();
  }, [creating]);

  const switchTo = (next: AuthMode) => {
    switched.current = true;
    setError("");
    setPassword("");
    setConfirmation("");
    setPasswordShown(false);
    setOwnMode(next);
    onModeChange?.(next);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (creating && password !== confirmation) {
      setError("The two passwords do not match.");
      setConfirmation("");
      return;
    }
    setBusy(true);
    try {
      if (creating) await Api.signUp(name.trim(), email.trim(), password);
      else await Api.signIn(email.trim(), password);
      onSignedIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : creating ? "Could not create the account." : "Could not sign in.");
      if (!creating) setPassword("");
    } finally {
      setBusy(false);
    }
  };

  // Both refs on the one email field: the panel's, so a link on the landing page can focus it, and
  // this form's own, so a switch can.
  const setEmailRef = (node: HTMLInputElement | null) => {
    ownEmailRef.current = node;
    if (typeof emailRef === "function") emailRef(node);
    else if (emailRef) emailRef.current = node;
  };

  const passwordType = passwordShown ? "text" : "password";

  return (
    <form className="sign-in-form" onSubmit={submit} aria-label={AUTH_COPY[mode].heading}>
      {creating && (
        <label className="control-field">
          <span className="control-label">Name</span>
          <input
            ref={nameRef}
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            maxLength={80}
            required
          />
        </label>
      )}
      <label className="control-field">
        <span className="control-label">Email</span>
        <input
          ref={setEmailRef}
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete={creating ? "email" : "username"}
          maxLength={120}
          required
          autoFocus={autoFocus}
        />
      </label>
      <label className="control-field password-field">
        <span className="control-label">Password</span>
        <input
          type={passwordType}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete={creating ? "new-password" : "current-password"}
          minLength={creating ? MINIMUM_PASSWORD_LENGTH : undefined}
          aria-describedby={creating ? "sign-up-password-hint" : undefined}
          required
        />
        {/* A button, not a checkbox: it does something rather than recording a preference, and
            it must not submit the form it sits inside. aria-pressed carries the state to a
            screen reader, which cannot see the icon change. */}
        <button
          type="button"
          className="password-reveal"
          onClick={() => setPasswordShown((shown) => !shown)}
          aria-pressed={passwordShown}
          aria-label={passwordShown ? "Hide password" : "Show password"}
          title={passwordShown ? "Hide password" : "Show password"}
        >
          {passwordShown ? <EyeSlash size={18} /> : <Eye size={18} />}
        </button>
      </label>
      {creating && (
        <>
          <p className="field-hint sign-in-hint" id="sign-up-password-hint">
            At least {MINIMUM_PASSWORD_LENGTH} characters. A few words strung together is easier to remember.
          </p>
          <label className="control-field">
            <span className="control-label">Password again</span>
            {/* Follows the reveal button above, so showing one shows both and a mismatch can be seen. */}
            <input
              type={passwordType}
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
        </>
      )}
      {error && (
        <p className="sign-in-error" role="alert">
          {error}
        </p>
      )}
      {/* Never greyed out for empty fields: they are required, so pressing it with one empty says
          which, instead of a dim button that does nothing and gives no reason. */}
      <button type="submit" className="primary-action sign-in-submit" disabled={busy}>
        {creating ? (busy ? "Creating account…" : "Create account") : busy ? "Signing in…" : "Sign in"}
      </button>
      <p className="sign-in-switch">
        {creating ? "Already have an account?" : "New here?"}{" "}
        <button type="button" className="sign-in-switch-button" onClick={() => switchTo(creating ? "sign-in" : "create")}>
          {creating ? "Sign in" : "Create account"}
        </button>
      </p>
    </form>
  );
});
