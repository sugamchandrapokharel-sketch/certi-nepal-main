import { MongoClient, type Db } from "mongodb";

const globalForMongo = globalThis as typeof globalThis & { mongoClientPromise?: Promise<MongoClient>; mongoDbPromise?: Promise<Db> };
let localClientPromise: Promise<MongoClient> | undefined;
function getClient() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not configured.");
  if (process.env.NODE_ENV === "production") {
    localClientPromise ??= new MongoClient(process.env.MONGODB_URI, { maxPoolSize: 10, serverSelectionTimeoutMS: 8000 }).connect();
    return localClientPromise;
  }
  globalForMongo.mongoClientPromise ??= new MongoClient(process.env.MONGODB_URI, { maxPoolSize: 10, serverSelectionTimeoutMS: 8000 }).connect();
  return globalForMongo.mongoClientPromise;
}

export function getDb(): Promise<Db> {
  globalForMongo.mongoDbPromise ??= (async () => {
    const client = await getClient();
    const db = client.db(process.env.MONGODB_DB || "certinepal");
    await Promise.all([
      db.collection("students").createIndex({ registration: 1 }, { unique: true, name: "student_registration_unique" }),
      db.collection("categories").createIndex({ code: 1 }, { unique: true, name: "category_code_unique" }),
      db.collection("certificates").createIndex({ number: 1 }, { unique: true, name: "certificate_number_unique" }),
      db.collection("certificates").createIndex({ studentId: 1, categoryId: 1 }),
      db.collection("admins").createIndex({ username: 1 }, { unique: true, name: "admin_username_unique" }),
      db.collection("sessions").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "session_expiry" }),
      db.collection("login_attempts").createIndex({ usernameKey: 1, attemptedAt: 1 }, { name: "login_attempts_username" }),
      db.collection("login_attempts").createIndex({ ipKey: 1, attemptedAt: 1 }, { name: "login_attempts_ip" }),
      db.collection("login_attempts").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "login_attempts_expiry" }),
    ]);
    return db;
  })();
  return globalForMongo.mongoDbPromise.catch((error) => {
    globalForMongo.mongoDbPromise = undefined;
    throw error;
  });
}
