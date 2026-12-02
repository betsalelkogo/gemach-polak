import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import path from "path";
import { cookies } from "next/headers";
import { viewDb } from "./store";
import { verifyPassword } from "./password";

export { verifyPassword };

const COOKIE = "pg_admin";
const DAY = 60 * 60 * 24;

function secret() {
  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv) return fromEnv;
  const database = process.env.NEON_DB?.trim();
  if (database) {
    return createHash("sha256").update(`polak-gemach:${database}`).digest("hex");
  }
  const file = path.join(process.cwd(), "data", "secret");
  if (!existsSync(file)) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, randomBytes(32).toString("hex"));
  }
  return readFileSync(file, "utf8").trim();
}

export function makeToken(sessionVersion: number) {
  const exp = Date.now() + 14 * DAY * 1000;
  const body = `${exp}.${sessionVersion}`;
  const sig = createHmac("sha256", secret()).update(body).digest("hex");
  return `${body}.${sig}`;
}

export function verifyToken(token: string, sessionVersion: number) {
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [exp, version, sig] = parts;
  if (Number(version) !== sessionVersion) return false;
  if (!exp || Number(exp) < Date.now()) return false;
  const body = `${exp}.${version}`;
  const expected = createHmac("sha256", secret()).update(body).digest("hex");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function isAdminRequest() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return false;
  const sessionVersion = await viewDb((db) => db.settings.sessionVersion);
  return verifyToken(token, sessionVersion);
}

export async function setAdminCookie(sessionVersion: number) {
  const jar = await cookies();
  jar.set(COOKIE, makeToken(sessionVersion), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 14 * DAY,
  });
}

export async function clearAdminCookie() {
  const jar = await cookies();
  jar.delete(COOKIE);
}

export function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}
