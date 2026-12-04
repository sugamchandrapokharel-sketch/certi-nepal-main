import { ObjectId } from "mongodb";
import { getCurrentAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";

const allowed = new Set(["students", "categories", "certificates"]);
const fileTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const maxFileBytes = 5 * 1024 * 1024;
const clean = (value: unknown, max = 250) => typeof value === "string" ? value.trim().slice(0, max) : "";
const duplicateError = (error: unknown) => !!error && typeof error === "object" && "code" in error && error.code === 11000;
function matchesFileType(type: string, bytes: Buffer) {
  if (type === "application/pdf") return bytes.subarray(0, 5).toString("ascii") === "%PDF-";
  if (type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === "image/png") return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (type === "image/webp") return bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP";
  return false;
}

export async function GET() {
  try {
    const user = await getCurrentAdmin();
    if (!user) return Response.json({ error: "Sign in required." }, { status: 401, headers: { "Cache-Control": "no-store" } });
    const db = await getDb();
    const [students, categories, certificates] = await Promise.all([
      db.collection("students").find().sort({ createdAt: -1 }).toArray(),
      db.collection("categories").find().sort({ name: 1 }).toArray(),
      db.collection("certificates").find({}, { projection: { "file.data": 0 } }).sort({ createdAt: -1 }).toArray(),
    ]);
    const serialize = (records: typeof students) => records.map((record) => ({ ...record, _id: record._id.toString() }));
    return Response.json({ students: serialize(students), categories: serialize(categories), certificates: serialize(certificates), user }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "The records database is unavailable. Check the MongoDB connection settings." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentAdmin();
    if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
    const body = await request.json();
    const collectionName = clean(body.collection, 30);
    const record = body.record && typeof body.record === "object" ? body.record as Record<string, unknown> : {};
    if (!allowed.has(collectionName)) return Response.json({ error: "Choose a valid record type." }, { status: 400 });
    if (collectionName === "categories" && user.role !== "admin") return Response.json({ error: "Administrator access is required to manage categories." }, { status: 403 });
    const db = await getDb();
    const now = new Date().toISOString();

    if (collectionName === "students") {
      const name = clean(record.name, 100); const registration = clean(record.registration, 40).toUpperCase();
      const email = clean(record.email, 254).toLowerCase(); const phone = clean(record.phone, 30);
      const faculty = clean(record.faculty, 80); const batch = clean(record.batch, 20);
      if (name.length < 2 || !registration || !faculty || !batch) return Response.json({ error: "Name, registration number, faculty and batch are required." }, { status: 400 });
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({ error: "Enter a valid email address." }, { status: 400 });
      await db.collection("students").insertOne({ name, registration, email, phone, faculty, batch, createdAt: now, updatedAt: now });
    }

    if (collectionName === "categories") {
      const name = clean(record.name, 80); const code = clean(record.code, 12).toUpperCase(); const description = clean(record.description, 300);
      if (name.length < 2 || !/^[A-Z0-9-]{2,12}$/.test(code)) return Response.json({ error: "Enter a category name and a 2–12 character code using letters, numbers or hyphens." }, { status: 400 });
      await db.collection("categories").insertOne({ name, code, description, createdAt: now, updatedAt: now });
    }

    if (collectionName === "certificates") {
      const number = clean(record.number, 50).toUpperCase();
      const studentId = clean(record.studentId, 24); const categoryId = clean(record.categoryId, 24);
      const issueDate = clean(record.issueDate, 10); const issuedBy = clean(record.issuedBy, 100);
      const status = clean(record.status, 20); const remarks = clean(record.remarks, 500);
      if (!number || !ObjectId.isValid(studentId) || !ObjectId.isValid(categoryId) || !/^\d{4}-\d{2}-\d{2}$/.test(issueDate) || !issuedBy || !["Issued", "Pending", "Revoked"].includes(status)) {
        return Response.json({ error: "Complete the certificate number, date, student, category, issuer and status." }, { status: 400 });
      }
      const [student, category] = await Promise.all([
        db.collection("students").findOne({ _id: new ObjectId(studentId) }),
        db.collection("categories").findOne({ _id: new ObjectId(categoryId) }),
      ]);
      if (!student || !category) return Response.json({ error: "The selected student or category no longer exists. Refresh and try again." }, { status: 400 });
      let file: { name: string; type: string; data: string } | undefined;
      if (record.file && typeof record.file === "object") {
        const incoming = record.file as Record<string, unknown>;
        const name = clean(incoming.name, 160); const type = clean(incoming.type, 80); const data = clean(incoming.data, maxFileBytes * 2);
        const raw = data.replace(/^data:[^,]+,/, "");
        const bytes = Buffer.from(raw, "base64");
        if (!name || !fileTypes.has(type) || bytes.length === 0 || bytes.length > maxFileBytes || bytes.toString("base64") !== raw || !matchesFileType(type, bytes)) {
          return Response.json({ error: "Attach a valid PDF, JPG, PNG or WebP file under 5 MB." }, { status: 400 });
        }
        file = { name, type, data: raw };
      }
      await db.collection("certificates").insertOne({ number, studentId: new ObjectId(studentId), categoryId: new ObjectId(categoryId), issueDate, issuedBy, status, remarks, ...(file ? { file } : {}), createdAt: now, updatedAt: now });
    }

    return Response.json({ saved: true }, { status: 201 });
  } catch (error) {
    if (duplicateError(error)) return Response.json({ error: "That registration number, category code or certificate number is already in use." }, { status: 409 });
    return Response.json({ error: "Could not save the record. Check the database connection and try again." }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getCurrentAdmin();
    if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
    if (user.role !== "admin") return Response.json({ error: "Administrator access is required to delete records." }, { status: 403 });
    const url = new URL(request.url); const collectionName = url.searchParams.get("collection") ?? ""; const id = url.searchParams.get("id") ?? "";
    if (!allowed.has(collectionName) || !ObjectId.isValid(id)) return Response.json({ error: "Choose a valid record." }, { status: 400 });
    const db = await getDb(); const objectId = new ObjectId(id);
    if (collectionName === "students" && await db.collection("certificates").findOne({ studentId: objectId })) return Response.json({ error: "This student has certificates. Delete or transfer those records before removing the student." }, { status: 409 });
    if (collectionName === "categories" && await db.collection("certificates").findOne({ categoryId: objectId })) return Response.json({ error: "This category is used by certificates and cannot be removed yet." }, { status: 409 });
    const result = await db.collection(collectionName).deleteOne({ _id: objectId });
    if (!result.deletedCount) return Response.json({ error: "This record was already removed." }, { status: 404 });
    return Response.json({ deleted: true });
  } catch {
    return Response.json({ error: "Could not delete this record. Please try again." }, { status: 503 });
  }
}
