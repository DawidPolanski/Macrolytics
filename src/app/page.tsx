import { auth } from "@/lib/auth";
import { Planner } from "@/components/planner";
import { Login } from "@/components/login";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (!process.env.NEON_AUTH_BASE_URL || !process.env.NEON_AUTH_COOKIE_SECRET || !process.env.DATABASE_URL) {
    return <main className="setup"><h1>Macrolytics</h1><p>Aplikacja wymaga konfiguracji Neon. Postępuj zgodnie z instrukcją w README.</p></main>;
  }
  const { data, error } = await auth().getSession();
  if (error) {
    console.error("Nie udało się odczytać sesji:", error);
    return <main className="setup"><h1>Macrolytics</h1><p>Nie udało się sprawdzić sesji. Spróbuj ponownie później.</p></main>;
  }
  return data?.user ? <Planner userId={data.user.id} email={data.user.email} /> : <Login />;
}
