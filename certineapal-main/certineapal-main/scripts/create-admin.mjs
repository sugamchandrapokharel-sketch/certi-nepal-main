import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { StringDecoder } from "node:string_decoder";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { MongoClient } from "mongodb";

const hashPassword = (password, salt) => new Promise((resolve, reject) => {
  scryptCallback(password, salt, 64, { N: 32_768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) => error ? reject(error) : resolve(key));
});

function promptHidden(label) {
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") throw new Error("Run this command in an interactive terminal so the password can be hidden.");
  stdout.write(label);
  stdin.setRawMode(true);
  stdin.resume();
  const decoder = new StringDecoder("utf8");
  return new Promise((resolve, reject) => {
    let value = "";
    const finish = (error) => {
      stdin.removeListener("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
      if (error) reject(error); else resolve(value);
    };
    const onData = (chunk) => {
      for (const character of decoder.write(chunk)) {
        if (character === "\u0003") return finish(new Error("Cancelled."));
        if (character === "\r" || character === "\n") return finish();
        if (character === "\u007f" || character === "\b") {
          value = Array.from(value).slice(0, -1).join("");
          stdout.write("\b \b");
        } else if (character >= " ") {
          value += character;
          stdout.write("*");
        }
      }
    };
    stdin.on("data", onData);
  });
}

let client;
try {
  if (!process.env.MONGODB_URI) throw new Error("Set MONGODB_URI in .env.local first.");
  const prompts = createInterface({ input: stdin, output: stdout });
  const username = (await prompts.question("Username (3–32 letters, numbers, dot, dash or underscore): ")).trim().toLowerCase();
  const role = (await prompts.question("Role [admin/staff] (default admin): ")).trim().toLowerCase() || "admin";
  prompts.close();
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) throw new Error("Username must be 3–32 characters and use letters, numbers, dots, dashes or underscores.");
  if (role !== "admin" && role !== "staff") throw new Error("Role must be admin or staff.");
  let password;
  while (true) {
    password = await promptHidden("Password (12+ characters): ");
    if (password.length < 12 || password.length > 256) {
      stdout.write("Password must be between 12 and 256 characters. Please try again.\n");
      continue;
    }
    const confirmation = await promptHidden("Confirm password: ");
    if (password === confirmation) break;
    stdout.write("Passwords do not match. Please try again.\n");
  }

  client = await new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 }).connect();
  const db = client.db(process.env.MONGODB_DB || "certinepal");
  const admins = db.collection("admins");
  await admins.createIndex({ username: 1 }, { unique: true, name: "admin_username_unique" });
  const salt = randomBytes(16);
  const passwordHash = await hashPassword(password, salt);
  await admins.insertOne({ username, passwordHash: passwordHash.toString("base64url"), passwordSalt: salt.toString("base64url"), role, active: true, createdAt: new Date(), updatedAt: new Date() });
  stdout.write(`Created ${role} account "${username}" in MongoDB.\n`);
} catch (error) {
  stdout.write(`${error instanceof Error ? error.message : "Could not create the account."}\n`);
  process.exitCode = 1;
} finally {
  if (client) await client.close();
}
