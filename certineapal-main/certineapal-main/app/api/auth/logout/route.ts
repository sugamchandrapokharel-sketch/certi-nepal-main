import { clearSession } from "@/lib/auth";

export async function POST() {
  try {
    await clearSession();
    return Response.json({ authenticated: false }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not end the session." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
