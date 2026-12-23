"use client";

import { createAuthClient } from "@neondatabase/auth/next";
import { useState } from "react";

const client = createAuthClient();
export function Login() {
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(form: FormData) {
    setBusy(true); setError("");
    try {
      const email = String(form.get("email"));
      const password = String(form.get("password"));
      const result = signup
        ? await client.signUp.email({ email, password, name: String(form.get("name")) })
        : await client.signIn.email({ email, password });
      if (result.error) setError(result.error.message || "Nie udało się zalogować.");
      else if (signup && !result.data?.token) setError("Konto utworzone. Jeśli wymagane jest potwierdzenie, sprawdź pocztę i zaloguj się.");
      else window.location.reload();
    } catch {
      setError("Nie udało się połączyć z usługą logowania.");
    } finally { setBusy(false); }
  }
  return <main className="auth-page"><section className="auth-card">
    <div className="brand-icon">✳</div><h1>Macrolytics</h1><p>Twój plan. Twoje tempo.</p>
    <h2>{signup ? "Utwórz konto" : "Witaj ponownie"}</h2>
    <form action={submit} className="form">
      {signup && <label>Imię<input name="name" required maxLength={100} autoComplete="name" /></label>}
      <label>E-mail<input name="email" type="email" required autoComplete="email" /></label>
      <label>Hasło<input name="password" type="password" minLength={8} required autoComplete={signup ? "new-password" : "current-password"} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? "Proszę czekać…" : signup ? "Zarejestruj się" : "Zaloguj się"}</button>
    </form>
    <button className="link" onClick={() => { setSignup(!signup); setError(""); }}>{signup ? "Masz już konto? Zaloguj się" : "Nie masz konta? Zarejestruj się"}</button>
  </section></main>;
}
