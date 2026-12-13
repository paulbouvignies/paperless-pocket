import { useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowRight, CloudOff, Eye, EyeOff, ScanLine, Search } from "lucide-react";
import { CodeError, lastUser, login, WrongPassword } from "../api";
import { Spinner } from "../components/ui";
import { t } from "../i18n";
import { appName } from "../appName";
import { Logo } from "../components/Logo";
import { setPrefs, usePrefs } from "../prefs";

/** Illustration plate : chemises et feuilles, mêmes formes et couleurs que l'icône. */
function Illustration() {
  return (
    <svg className="login-art" viewBox="0 0 420 300" aria-hidden="true">
      <g transform="rotate(-8 120 170)">
        <path d="M30 110 a14 14 0 0 1 14 -14 h62 l22 22 h98 a14 14 0 0 1 14 14 v126 a14 14 0 0 1 -14 14 h-182 a14 14 0 0 1 -14 -14 z" className="art-1" />
        <path d="M24 158 a14 14 0 0 1 14 -14 h196 a14 14 0 0 1 14 14 l-11 106 a14 14 0 0 1 -14 12 h-174 a14 14 0 0 1 -14 -12 z" className="art-2" />
      </g>
      <g transform="rotate(5 300 150)">
        <rect x="226" y="40" width="150" height="196" rx="10" fill="#fbf7ee" />
        <path d="M248 78 h88 M248 102 h106 M248 126 h70 M248 172 h96 M248 196 h60" stroke="#d8cfbc" strokeWidth="9" strokeLinecap="round" />
        <rect x="248" y="140" width="40" height="18" rx="5" fill="#f2b24a" />
      </g>
      <path d="M96 128 a14 14 0 0 1 14 -14 h60 l20 22 h96 a14 14 0 0 1 14 14 v110 a14 14 0 0 1 -14 14 h-176 a14 14 0 0 1 -14 -14 z" fill="#d98a1f" />
      <rect x="128" y="96" width="140" height="120" rx="8" fill="#fbf7ee" transform="rotate(-4 198 156)" />
      <path d="M148 128 h84 M148 150 h100" stroke="#d8cfbc" strokeWidth="8" strokeLinecap="round" transform="rotate(-4 198 156)" />
      <path d="M88 178 a14 14 0 0 1 14 -14 h196 a14 14 0 0 1 14 14 l-11 98 a14 14 0 0 1 -14 12 h-174 a14 14 0 0 1 -14 -12 z" fill="#f2b24a" />
      <rect x="172" y="200" width="56" height="10" rx="5" fill="#d98a1f" />
    </svg>
  );
}

export function Login() {
  const keep = usePrefs().offline;
  const [username, setUsername] = useState(lastUser);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [askCode, setAskCode] = useState(false);
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(0);
  const pwd = useRef<HTMLInputElement>(null);
  const user = useRef<HTMLInputElement>(null);
  const otp = useRef<HTMLInputElement>(null);
  const offline = typeof navigator !== "undefined" && !navigator.onLine;

  // Après une erreur, le formulaire est recréé pour rejouer l'animation : il faut redonner le focus.
  useEffect(() => {
    (askCode ? otp : username ? pwd : user).current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askCode, shake]);

  const backToPassword = () => {
    setAskCode(false);
    setCode("");
    setPassword("");
  };

  async function signIn(otpCode: string) {
    if (!username || !password || busy || (askCode && otpCode.length < 6)) return;
    setBusy(true);
    setError(null);
    try {
      await login(username.trim(), password, askCode ? otpCode : undefined);
    } catch (err) {
      if (err instanceof CodeError && !askCode) {
        setAskCode(true);
        return;
      }
      setError((err as Error).message);
      setShake((n) => n + 1);
      setCode("");
      // Une coupure réseau ne doit pas obliger à ressaisir le mot de passe.
      if (err instanceof WrongPassword) backToPassword();
    } finally {
      setBusy(false);
    }
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    signIn(code);
  };

  const onCode = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    if (digits.length === 6) signIn(digits);
  };

  const capsCheck = (e: React.KeyboardEvent) => setCaps(e.getModifierState?.("CapsLock") ?? false);

  return (
    <div className="login">
      <aside className="login-side">
        <div className="login-brand">
          <Logo />
          {appName()}
        </div>
        <div className="login-pitch">
          <Illustration />
          <h2>{t("All your papers, sorted and found in a moment.")}</h2>
          <ul>
            <li>
              <Search size={16} /> {t("Search the text of every document")}
            </li>
            <li>
              <ScanLine size={16} /> {t("Import a photo from your phone")}
            </li>
            <li>
              <CloudOff size={16} /> {t("Read your documents without a network")}
            </li>
          </ul>
        </div>
        <div className="login-foot">{t("Powered by Paperless-ngx")}</div>
      </aside>

      <main className="login-main">
        <form key={shake} className={`login-form ${shake ? "shake" : ""}`} onSubmit={submit}>
          <Logo className="login-icon" />
          <h1>{askCode ? t("Verification code") : t("Welcome back")}</h1>
          <p className="muted">
            {askCode ? t("Enter the 6-digit code from your authenticator app.") : t("Sign in with your Paperless account.")}
          </p>

          {offline && (
            <div className="login-alert login-warn">
              <CloudOff size={16} /> {t("You are offline: signing in requires a network.")}
            </div>
          )}
          {error && (
            <div className="login-alert" role="alert">
              <AlertCircle size={16} /> {error}
            </div>
          )}

          {askCode ? (
            <label className="field">
              <span>{t("Verification code")}</span>
              <input
                ref={otp}
                className="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                readOnly={busy}
                onChange={(e) => onCode(e.target.value)}
              />
            </label>
          ) : (
            <>
              <label className="field">
                <span>{t("Username")}</span>
                <input
                  ref={user}
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </label>
              <label className="field">
                <span>{t("Password")}</span>
                <div className="pwd">
                  <input
                    ref={pwd}
                    type={show ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={capsCheck}
                    onKeyUp={capsCheck}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setShow(!show)}
                    aria-label={show ? t("Hide password") : t("Show password")}
                    title={show ? t("Hide") : t("Show")}
                  >
                    {show ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {caps && <small className="caps">{t("Caps Lock is on")}</small>}
              </label>

              <label className="check-row">
                <input type="checkbox" checked={keep} onChange={(e) => setPrefs({ offline: e.target.checked })} />{" "}
                {t("Keep my documents on this device to read them offline")}
              </label>
            </>
          )}

          <button className="btn btn-primary btn-block login-submit" disabled={busy || !username || !password || (askCode && code.length < 6)}>
            {busy ? <Spinner size={15} /> : <>{t("Sign in")} <ArrowRight size={16} /></>}
          </button>
          {askCode && (
            <button
              type="button"
              className="btn btn-block"
              disabled={busy}
              onClick={() => {
                backToPassword();
                setUsername("");
                setError(null);
              }}
            >
              {t("Use another account")}
            </button>
          )}
        </form>
      </main>
    </div>
  );
}
