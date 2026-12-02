import { randomBytes, randomUUID } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { hashPassword } from "./password";
import { equipment } from "./equipment";
import type { Db, Loan, Product, PublicProduct } from "./types";

const dbPath = path.join(process.cwd(), "data", "db.json");

const ACTIVE = new Set<Loan["status"]>([
  "pending_payment",
  "payment_confirmed",
  "borrowed",
]);

let queue: Promise<void> = Promise.resolve();

export const gemachDefaults = {
  gemachName: 'גמ"ח חסד חנה',
  dedication: 'לעילוי נשמת חנה בת חיה שרה ז"ל',
  phone: "0525522317",
  area: "ברם רעים",
  contactName: "משפחת פולק",
  usageNote: 'השימוש בגמ"ח הוא לשימוש פרטי בלבד, לא למטרות רווח ומסחר.',
  deposit: 100,
  payboxLink: "https://links.payboxapp.com/wOKfWhCFq3b",
};

function seed(): Db {
  const now = new Date().toISOString();
  const samples = equipment.map((item) => ({ ...item, details: "" }));
  return {
    products: samples.map((item) => ({
      ...item,
      id: randomUUID(),
      available: true,
      createdAt: now,
    })),
    loans: [],
    settings: {
      ...gemachDefaults,
      adminPasswordHash: hashPassword("1234"),
      sessionVersion: 1,
    },
  };
}

export function presentSettings(settings: Db["settings"]) {
  return {
    ...gemachDefaults,
    gemachName: settings.gemachName,
    dedication: settings.dedication,
    phone: settings.phone,
    area: settings.area,
    contactName: settings.contactName,
    usageNote: settings.usageNote,
    deposit: settings.deposit,
    payboxLink: settings.payboxLink,
  };
}

async function readDb(): Promise<Db> {
  try {
    const raw = await readFile(dbPath, "utf8");
    const db = JSON.parse(raw) as Db;
    db.settings = { ...gemachDefaults, ...db.settings };
    db.settings.sessionVersion ??= 1;
    return db;
  } catch {
    const db = seed();
    await writeDb(db);
    return db;
  }
}

async function writeDb(db: Db) {
  await mkdir(path.dirname(dbPath), { recursive: true });
  await writeFile(dbPath, JSON.stringify(db, null, 2));
}

function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function withDb<T>(mutate: (db: Db) => T | Promise<T>): Promise<T> {
  return enqueue(async () => {
    const db = await readDb();
    const result = await mutate(db);
    await writeDb(db);
    return result;
  });
}

export function viewDb<T>(read: (db: Db) => T | Promise<T>): Promise<T> {
  return enqueue(async () => read(await readDb()));
}

export { readDb };

export function activeLoan(db: Db, productId: string) {
  return db.loans.find((loan) => loan.productId === productId && ACTIVE.has(loan.status));
}

export function publicProduct(db: Db, product: Product): PublicProduct {
  const loan = activeLoan(db, product.id);
  if (loan?.status === "borrowed") {
    return { ...product, state: "borrowed", canReserve: false };
  }
  if (loan?.status === "payment_confirmed") {
    return { ...product, state: "payment_confirmed", canReserve: false };
  }
  if (loan?.status === "pending_payment") {
    return { ...product, state: "pending_payment", canReserve: false };
  }
  if (!product.available) {
    return { ...product, state: "unavailable", canReserve: false };
  }
  return { ...product, state: "available", canReserve: true };
}

export function makeCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(4);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

const IMAGE_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/heic": ".heic",
  "image/heif": ".heif",
};

export async function saveImage(file: File) {
  const extFromName = path.extname(file.name || "").toLowerCase();
  const known = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".heif"];
  const ext = IMAGE_EXT[file.type] || (known.includes(extFromName) ? extFromName : "");
  if (!ext) {
    throw new Error("יש להעלות קובץ תמונה");
  }
  if (file.size <= 0) {
    throw new Error("התמונה ריקה");
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error("התמונה גדולה מ־8 מגה");
  }
  const filename = `${Date.now()}-${randomBytes(4).toString("hex")}${ext}`;
  const dir = path.join(process.cwd(), "public", "uploads");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, filename), Buffer.from(await file.arrayBuffer()));
  return `/uploads/${filename}`;
}
