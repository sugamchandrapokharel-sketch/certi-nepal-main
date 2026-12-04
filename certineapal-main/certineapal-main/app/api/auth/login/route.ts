import { authenticateAdmin, setSessionCookie } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    const remoteAddress = request.headers.get("x-real-ip")?.trim() || forwarded || "unknown";
    const result = await authenticateAdmin(body.username, body.password, remoteAddress);
    if (!result.ok && result.retryAfter > 0) {
      return Response.json({ error: "Too many failed attempts. Try again later." }, { status: 429, headers: { "Retry-After": String(result.retryAfter), "Cache-Control": "no-store" } });
    }
    if (!result.ok) return Response.json({ error: "The username or password is incorrect." }, { status: 401, headers: { "Cache-Control": "no-store" } });
    await setSessionCookie(result.token, result.expiresAt);
    return Response.json({ authenticated: true, user: result.principal }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error && error.message.includes("SESSION_SECRET") ? error.message : "Could not sign in. Check the MongoDB connection and try again.";
    return Response.json({ error: message }, { status: 503 });
  }
}
