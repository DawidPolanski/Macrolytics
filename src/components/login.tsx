"use client";

import { createAuthClient } from "@neondatabase/auth/next";
import { useState } from "react";
import styles from "./login.module.css";

const client = createAuthClient();

function BrandMark() {
  return (
    <svg
      className={styles.brandMark}
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    >
      <path d="M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12" />
    </svg>
  );
}

function Brand() {
  return (
    <div className={styles.brand}>
      <span className={styles.brandIcon}><BrandMark /></span>
      <span className={styles.brandText}>
        <strong>Macrolytics</strong>
        <small>Twój plan. Twoje tempo.</small>
      </span>
    </div>
  );
}

function PasswordToggle({ visible, onClick }: { visible: boolean; onClick: () => void }) {
  return (
    <button
      className={styles.passwordToggle}
      type="button"
      aria-label={visible ? "Ukryj hasło" : "Pokaż hasło"}
      aria-pressed={visible}
      onClick={onClick}
    >
      {visible ? (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" />
          <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5.2 0 8.7 4.2 9.5 7-.3 1-1 2.1-2 3.1M6.2 6.2C3.9 7.7 2.7 10 2.5 12c.5 2.1 3.8 7 9.5 7 1.4 0 2.7-.3 3.8-.9" />
        </svg>
      ) : (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.5 12s3.2-7 9.5-7 9.5 7 9.5 7-3.2 7-9.5 7-9.5-7-9.5-7Z" />
          <circle cx="12" cy="12" r="2.5" />
        </svg>
      )}
    </button>
  );
}

export function Login() {
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function submit(form: FormData) {
    setBusy(true);
    setError("");

    try {
      const email = String(form.get("email"));
      const password = String(form.get("password"));
      const result = signup
        ? await client.signUp.email({ email, password, name: String(form.get("name")) })
        : await client.signIn.email({ email, password });

      if (result.error) {
        setError(result.error.message || "Nie udało się zalogować.");
      } else if (signup && !result.data?.token) {
        setError("Konto utworzone. Jeśli wymagane jest potwierdzenie, sprawdź pocztę i zaloguj się.");
      } else {
        window.location.reload();
      }
    } catch {
      setError("Nie udało się połączyć z usługą logowania.");
    } finally {
      setBusy(false);
    }
  }

  function toggleMode() {
    setSignup(!signup);
    setError("");
    setShowPassword(false);
  }

  return (
    <main className={styles.page}>
      <div className={styles.frame}>
        <section className={styles.intro} aria-label="Macrolytics">
          <Brand />
          <div className={styles.introCopy}>
            <span className={styles.eyebrow}>PLANER POSIŁKÓW I MAKRO</span>
            <h2>Jedz świadomie.<br /><span>Trenuj po swojemu.</span></h2>
            <p>Planuj posiłki, śledź makroskładniki i realizuj cele na własnych zasadach.</p>
          </div>
          <div className={styles.preview} aria-hidden="true">
            <div className={styles.previewHeader}>
              <span>TWÓJ PLAN</span><span className={styles.previewBadge}>TEN TYDZIEŃ</span>
            </div>
            <div className={styles.previewSummary}>
              <span>Dzisiejszy cel</span><strong>2 150 <small>kcal</small></strong>
            </div>
            <div className={styles.macroRows}>
              <div className={styles.macroRow}><span>Białko</span><i><b className={styles.proteinBar} /></i><strong>128 g</strong></div>
              <div className={styles.macroRow}><span>Węglowodany</span><i><b className={styles.carbsBar} /></i><strong>214 g</strong></div>
              <div className={styles.macroRow}><span>Tłuszcze</span><i><b className={styles.fatBar} /></i><strong>62 g</strong></div>
            </div>
          </div>
          <p className={styles.tagline}>Dobre nawyki, tydzień po tygodniu.</p>
        </section>

        <section className={styles.panel} aria-labelledby="auth-heading">
          <div className={styles.mobileBrand}><Brand /></div>
          <div className={styles.panelHeading}>
            <span className={styles.panelEyebrow}>{signup ? "DOŁĄCZ DO MACROLYTICS" : "TWOJA PRZESTRZEŃ"}</span>
            <h1 id="auth-heading">{signup ? "Zacznij planować" : "Witaj ponownie"}</h1>
            <p>{signup ? "Utwórz konto i miej swój plan zawsze pod ręką." : "Zaloguj się, aby wrócić do swojego planu."}</p>
          </div>

          <form action={submit} className={styles.form}>
            {signup && (
              <div className={styles.field}>
                <label htmlFor="auth-name">Imię</label>
                <input
                  className={styles.input}
                  id="auth-name"
                  name="name"
                  required
                  maxLength={100}
                  autoComplete="name"
                  placeholder="Jak mamy się do Ciebie zwracać?"
                />
              </div>
            )}

            <div className={styles.field}>
              <label htmlFor="auth-email">Adres e-mail</label>
              <div className={styles.inputWrap}>
                <svg className={styles.fieldIcon} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="5" width="18" height="14" rx="3" />
                  <path d="m4 7 8 6 8-6" />
                </svg>
                <input
                  className={styles.input}
                  id="auth-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="ty@example.com"
                />
              </div>
            </div>

            <div className={styles.field}>
              <label htmlFor="auth-password">Hasło</label>
              <div className={styles.inputWrap}>
                <svg className={styles.fieldIcon} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="4" y="10" width="16" height="11" rx="2.5" />
                  <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2" />
                </svg>
                <input
                  className={`${styles.input} ${styles.passwordInput}`}
                  id="auth-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  minLength={8}
                  required
                  autoComplete={signup ? "new-password" : "current-password"}
                  placeholder={signup ? "Minimum 8 znaków" : "Wpisz swoje hasło"}
                />
                <PasswordToggle visible={showPassword} onClick={() => setShowPassword(!showPassword)} />
              </div>
              {signup && <span className={styles.hint}>Użyj co najmniej 8 znaków.</span>}
            </div>

            {error && <p className={styles.error} role="alert" aria-live="polite">{error}</p>}

            <button className={styles.submit} type="submit" disabled={busy}>
              {busy && <span className={styles.spinner} aria-hidden="true" />}
              {busy ? "Chwilka…" : signup ? "Utwórz konto" : "Zaloguj się"}
              {!busy && <span aria-hidden="true">→</span>}
            </button>
          </form>

          <p className={styles.modeSwitch}>
            {signup ? "Masz już konto?" : "Nie masz jeszcze konta?"}
            <button type="button" onClick={toggleMode} disabled={busy}>
              {signup ? "Zaloguj się" : "Utwórz konto"}
            </button>
          </p>
          <p className={styles.privacyNote}>Twoje dane są przypisane do Twojego konta.</p>
        </section>
      </div>
    </main>
  );
}
