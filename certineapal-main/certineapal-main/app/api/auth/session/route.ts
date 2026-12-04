import { getCurrentAdmin } from "@/lib/auth";

export async function GET() {
  try {
    const user = await getCurrentAdmin();
    return Response.json({ authenticated: !!user, user }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not check the session. Verify the MongoDB connection." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
