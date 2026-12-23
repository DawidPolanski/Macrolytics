"use client";

import { createAuthClient } from "@neondatabase/auth/next";
import Image from "next/image";
import { useState } from "react";
import styles from "./login.module.css";

const client = createAuthClient();

function Brand() {
  return (
    <div className={styles.brand}>
      <Image src="/macrolytics-logo.png" alt="" width={46} height={46} className={styles.brandIcon} />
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

type Mode = "signin" | "signup" | "forgot" | "reset";
const headings: Record<Mode, { eyebrow: string; title: string; text: string; submit: string }> = {
  signin: { eyebrow: "TWOJA PRZESTRZEŃ", title: "Witaj ponownie", text: "Zaloguj się, aby wrócić do swojego planu.", submit: "Zaloguj się" },
  signup: { eyebrow: "DOŁĄCZ DO MACROLYTICS", title: "Zacznij planować", text: "Utwórz konto i miej swój plan zawsze pod ręką.", submit: "Utwórz konto" },
  forgot: { eyebrow: "RESET HASŁA", title: "Nie pamiętasz hasła?", text: "Podaj e-mail, a wyślemy Ci kod do ustawienia nowego.", submit: "Wyślij kod" },
  reset: { eyebrow: "RESET HASŁA", title: "Ustaw nowe hasło", text: "Jeśli konto istnieje, kod jest już w Twojej skrzynce.", submit: "Zmień hasło" },
};

export function Login() {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const signup = mode === "signup";
  const heading = headings[mode];

  async function submit(form: FormData) {
    setBusy(true);
    setError("");

    try {
      const address = String(form.get("email") ?? email);
      const password = String(form.get("password") ?? "");
      setEmail(address);

      if (mode === "forgot") {
        const sent = await client.emailOtp.sendVerificationOtp({ email: address, type: "forget-password" });
        if (sent.error) setError(sent.error.message || "Nie udało się wysłać kodu.");
        else setMode("reset");
        return;
      }
      if (mode === "reset") {
        const changed = await client.emailOtp.resetPassword({ email: address, otp: String(form.get("code")).trim(), password });
        if (changed.error) { setError(changed.error.message || "Nie udało się zmienić hasła. Sprawdź kod."); return; }
      }
      const result = signup
        ? await client.signUp.email({ email: address, password, name: String(form.get("name")) })
        : await client.signIn.email({ email: address, password });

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

  function switchMode(next: Mode) {
    setMode(next);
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
          <p className={styles.tagline}>Dobre nawyki, tydzień po tygodniu.</p>
        </section>

        <section className={styles.panel} aria-labelledby="auth-heading">
          <div className={styles.mobileBrand}><Brand /></div>
          <div className={styles.panelHeading}>
            <span className={styles.panelEyebrow}>{heading.eyebrow}</span>
            <h1 id="auth-heading">{heading.title}</h1>
            <p>{heading.text}</p>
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

            {mode !== "reset" && <div className={styles.field}>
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
                  defaultValue={email}
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="adres@email.pl"
                />
              </div>
            </div>}

            {mode === "reset" && <div className={styles.field}>
              <label htmlFor="auth-code">Kod z e-maila</label>
              <input className={styles.input} id="auth-code" name="code" required inputMode="numeric" autoComplete="one-time-code" />
            </div>}

            {mode !== "forgot" && <div className={styles.field}>
              <label htmlFor="auth-password">{mode === "reset" ? "Nowe hasło" : "Hasło"}</label>
              <div className={styles.inputWrap}>
                <svg className={styles.fieldIcon} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="4" y="10" width="16" height="11" rx="2.5" />
                  <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2" />
                </svg>
                <input
                  key={mode}
                  className={`${styles.input} ${styles.passwordInput}`}
                  id="auth-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  minLength={8}
                  required
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  placeholder={mode === "signin" ? "Wpisz swoje hasło" : "Minimum 8 znaków"}
                />
                <PasswordToggle visible={showPassword} onClick={() => setShowPassword(!showPassword)} />
              </div>
              {signup && <span className={styles.hint}>Użyj co najmniej 8 znaków.</span>}
            </div>}

            {error && <p className={styles.error} role="alert" aria-live="polite">{error}</p>}

            <button className={styles.submit} type="submit" disabled={busy}>
              {busy && <span className={styles.spinner} aria-hidden="true" />}
              {busy ? "Chwilka…" : heading.submit}
              {!busy && <span aria-hidden="true">→</span>}
            </button>
          </form>

          {mode === "signin" && <p className={styles.modeSwitch}>
            <button type="button" onClick={() => switchMode("forgot")} disabled={busy}>Nie pamiętam hasła</button>
          </p>}
          <p className={styles.modeSwitch}>
            {mode === "signin" ? "Nie masz jeszcze konta?" : signup ? "Masz już konto?" : ""}
            <button type="button" onClick={() => switchMode(mode === "signin" ? "signup" : "signin")} disabled={busy}>
              {mode === "signin" ? "Utwórz konto" : signup ? "Zaloguj się" : "Wróć do logowania"}
            </button>
          </p>
          <p className={styles.privacyNote}>Twoje dane są przypisane do Twojego konta.</p>
        </section>
      </div>
    </main>
  );
}
