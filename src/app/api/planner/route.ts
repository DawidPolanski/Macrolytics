import { neon } from "@neondatabase/serverless";
import { auth } from "@/lib/auth";
import { emptyPlanner, plannerSchema, plannerUpdateSchema } from "@/lib/planner";
import { z } from "zod";

async function userId() {
  const { data, error } = await auth().getSession();
  if (error) throw error;
  return data?.user?.id;
}

export async function GET() {
  try {
    const user = await userId();
    if (!user) return Response.json({ error: "Zaloguj się ponownie." }, { status: 401 });
    const sql = neon(process.env.DATABASE_URL!);
    await sql`INSERT INTO planner_states (user_id, data) VALUES (${user}, ${JSON.stringify(emptyPlanner())}::jsonb) ON CONFLICT (user_id) DO NOTHING`;
    const rows = await sql`SELECT data, revision FROM planner_states WHERE user_id = ${user}`;
    const parsed = plannerSchema.safeParse(rows[0]?.data);
    if (!parsed.success) throw new Error("Nieprawidłowe dane w bazie.");
    return Response.json({ data: parsed.data, revision: rows[0].revision });
  } catch (error) {
    console.error("Błąd odczytu planera:", error);
    return Response.json({ error: "Nie udało się odczytać danych z bazy." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const origin = request.headers.get("origin");
    if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: "Nieprawidłowe źródło żądania." }, { status: 403 });
    const user = await userId();
    if (!user) return Response.json({ error: "Zaloguj się ponownie." }, { status: 401 });
    if (Number(request.headers.get("content-length")) > 500000) return Response.json({ error: "Dane są zbyt duże." }, { status: 413 });
    const body = await request.text();
    if (body.length > 500000) return Response.json({ error: "Dane są zbyt duże." }, { status: 413 });
    let json: unknown;
    try { json = JSON.parse(body); } catch { return Response.json({ error: "Nieprawidłowy JSON." }, { status: 400 }); }
    const parsed = z.object({ data: plannerUpdateSchema, revision: z.number().int().min(0) }).safeParse(json);
    if (!parsed.success) return Response.json({ error: "Nieprawidłowe dane planera. Jeśli korzystasz ze starszej wersji aplikacji, odśwież stronę." }, { status: 400 });
    const sql = neon(process.env.DATABASE_URL!);
    const rows = await sql`UPDATE planner_states SET data = ${JSON.stringify(parsed.data.data)}::jsonb, revision = revision + 1, updated_at = now() WHERE user_id = ${user} AND revision = ${parsed.data.revision} RETURNING revision`;
    if (!rows.length) return Response.json({ error: "Dane zmieniono w innej karcie lub na innym urządzeniu. Odśwież stronę; lokalna kopia pozostanie w przeglądarce." }, { status: 409 });
    return Response.json({ revision: rows[0].revision });
  } catch (error) {
    console.error("Błąd zapisu planera:", error);
    return Response.json({ error: "Nie udało się zapisać danych w bazie." }, { status: 500 });
  }
}
