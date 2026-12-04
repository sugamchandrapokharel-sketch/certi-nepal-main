import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";

const cookieName = "certinepal_session";
const sessionDurationMs = 8 * 60 * 60 * 1000;
const attemptWindowMs = 15 * 60 * 1000;
const usernameAttemptLimit = 5;
const ipAttemptLimit = 20;
const hashBytes = 64;
const scryptOptions = { N: 32_768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export type AdminPrincipal = { id: string; username: string; role: "admin" | "staff" };
type AdminRecord = { _id: ObjectId; username: string; passwordHash: string; passwordSalt: string; role: "admin" | "staff"; active: boolean };
type SessionRecord = { _id: string; adminId: ObjectId; createdAt: Date; expiresAt: Date };

function sessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be set to a random value of at least 32 characters.");
  return secret;
}

function keyedHash(value: string) {
  return createHmac("sha256", sessionSecret()).update(value).digest("hex");
}

function derivePassword(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scryptCallback(password, salt, hashBytes, scryptOptions, (error, derivedKey) => error ? reject(error) : resolve(derivedKey));
  });
}

function safeEqual(left: Buffer, right: Buffer) {
  return left.length === right.length && timingSafeEqual(left, right);
}

export function normalizeUsername(username: string) { return username.trim().toLowerCase(); }

export async function hashPassword(password: string) {
  if (password.length < 12 || password.length > 256) throw new Error("Password must be between 12 and 256 characters.");
  const salt = randomBytes(16);
  const hash = await derivePassword(password, salt);
  return { passwordHash: hash.toString("base64url"), passwordSalt: salt.toString("base64url") };
}

export async function authenticateAdmin(usernameInput: unknown, passwordInput: unknown, remoteAddress: string) {
  const username = typeof usernameInput === "string" ? normalizeUsername(usernameInput) : "";
  const password = typeof passwordInput === "string" ? passwordInput : "";
  if (username.length > 64 || password.length > 256) return { ok: false as const, retryAfter: 0 };

  const db = await getDb();
  const attempts = db.collection("login_attempts");
  const usernameKey = keyedHash(`username:${username}`);
  const ipKey = keyedHash(`ip:${remoteAddress || "unknown"}`);
  const cutoff = new Date(Date.now() - attemptWindowMs);
  const [usernameCount, ipCount] = await Promise.all([
    attempts.countDocuments({ usernameKey, attemptedAt: { $gte: cutoff } }),
    attempts.countDocuments({ ipKey, attemptedAt: { $gte: cutoff } }),
  ]);

  const retryTimes: number[] = [];
  if (usernameCount >= usernameAttemptLimit) {
    const oldest = await attempts.find({ usernameKey, attemptedAt: { $gte: cutoff } }).sort({ attemptedAt: 1 }).limit(usernameAttemptLimit).project<{ attemptedAt: Date }>({ attemptedAt: 1 }).toArray();
    if (oldest[0]) retryTimes.push(oldest[0].attemptedAt.getTime() + attemptWindowMs);
  }
  if (ipCount >= ipAttemptLimit) {
    const oldest = await attempts.find({ ipKey, attemptedAt: { $gte: cutoff } }).sort({ attemptedAt: 1 }).limit(ipAttemptLimit).project<{ attemptedAt: Date }>({ attemptedAt: 1 }).toArray();
    if (oldest[0]) retryTimes.push(oldest[0].attemptedAt.getTime() + attemptWindowMs);
  }
  if (retryTimes.length) return { ok: false as const, retryAfter: Math.max(1, Math.ceil((Math.max(...retryTimes) - Date.now()) / 1000)) };

  const admin = await db.collection<AdminRecord>("admins").findOne({ username, active: true });
  const salt = admin ? Buffer.from(admin.passwordSalt, "base64url") : Buffer.alloc(16, 7);
  const actualHash = await derivePassword(password, salt);
  const expectedHash = admin ? Buffer.from(admin.passwordHash, "base64url") : Buffer.alloc(hashBytes);
  if (!admin || !safeEqual(actualHash, expectedHash)) {
    const now = new Date();
    await attempts.insertOne({ usernameKey, ipKey, attemptedAt: now, expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000) });
    return { ok: false as const, retryAfter: 0 };
  }

  await attempts.deleteMany({ usernameKey });
  const token = randomBytes(32).toString("base64url");
  const tokenHash = keyedHash(`session:${token}`);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + sessionDurationMs);
  await db.collection<SessionRecord>("sessions").insertOne({ _id: tokenHash, adminId: admin._id, createdAt: now, expiresAt });
  return { ok: true as const, token, expiresAt, principal: { id: admin._id.toString(), username: admin.username, role: admin.role } satisfies AdminPrincipal };
}

export async function getCurrentAdmin(): Promise<AdminPrincipal | null> {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token || token.length > 100) return null;
  const tokenHash = keyedHash(`session:${token}`);
  const db = await getDb();
  const session = await db.collection<SessionRecord>("sessions").findOne({ _id: tokenHash, expiresAt: { $gt: new Date() } });
  if (!session || !(session.adminId instanceof ObjectId)) return null;
  const admin = await db.collection<AdminRecord>("admins").findOne({ _id: session.adminId, active: true });
  if (!admin) return null;
  return { id: admin._id.toString(), username: admin.username, role: admin.role };
}

export async function setSessionCookie(token: string, expiresAt: Date) {
  const cookieStore = await cookies();
  cookieStore.set(cookieName, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", expires: expiresAt });
}

export async function clearSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(cookieName)?.value;
  try {
    if (token) {
      const tokenHash = keyedHash(`session:${token}`);
      await (await getDb()).collection<SessionRecord>("sessions").deleteOne({ _id: tokenHash });
    }
  } finally {
    cookieStore.delete(cookieName);
  }
}
