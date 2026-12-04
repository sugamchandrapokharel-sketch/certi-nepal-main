import { ObjectId } from "mongodb";
import { getCurrentAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET(request: Request) {
  try {
    if (!await getCurrentAdmin()) return Response.json({ error: "Sign in required." }, { status: 401 });
    const id = new URL(request.url).searchParams.get("id");
    if (!id || !ObjectId.isValid(id)) return Response.json({ error: "Invalid certificate." }, { status: 400 });
    const certificate = await (await getDb()).collection("certificates").findOne({ _id: new ObjectId(id) }, { projection: { file: 1, number: 1 } });
    if (!certificate?.file?.data) return Response.json({ error: "No scanned copy attached." }, { status: 404 });
    const originalName = String(certificate.file.name || certificate.number || "certificate").replace(/[\r\n/\\]/g, "_");
    const fallbackName = originalName.replace(/[^\x20-\x7E";]/g, "_").replace(/"/g, "_");
    return new Response(Buffer.from(certificate.file.data, "base64"), {
      headers: {
        "Content-Type": certificate.file.type || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${fallbackName}"; filename*=UTF-8''${encodeURIComponent(originalName)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return Response.json({ error: "The attachment could not be retrieved." }, { status: 503 });
  }
}
