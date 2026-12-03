/*
 * The sign-in form on its own, so the landing page and the plain sign-in screen ask in the same
 * words and fail in the same way.
 */
import { forwardRef, useState } from "react";
import { Api } from "./api";
import { Eye, EyeSlash } from "./ui-icons";

export const SignInForm = forwardRef<HTMLInputElement, { onSignedIn: () => void; autoFocus?: boolean }>(
  function SignInForm({ onSignedIn, autoFocus }, emailRef) {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [passwordShown, setPasswordShown] = useState(false);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    const submit = async (event: React.FormEvent) => {
      event.preventDefault();
      if (busy) return;
      setBusy(true);
      setError("");
      try {
        await Api.signIn(email.trim(), password);
        onSignedIn();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not sign in.");
        setPassword("");
      } finally {
        setBusy(false);
      }
    };

    return (
      <form className="sign-in-form" onSubmit={submit}>
        <label className="control-field">
          <span className="control-label">Email</span>
          <input
            ref={emailRef}
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="username"
            required
            autoFocus={autoFocus}
          />
        </label>
        <label className="control-field password-field">
          <span className="control-label">Password</span>
          <input
            type={passwordShown ? "text" : "password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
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
        {error && (
          <p className="sign-in-error" role="alert">
            {error}
          </p>
        )}
        {/* Never greyed out for empty fields: both are required, so pressing it with one empty
            says which, instead of a dim button that does nothing and gives no reason. */}
        <button type="submit" className="primary-action sign-in-submit" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    );
  }
);
