import { randomBytes, randomUUID } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import type { PoolClient } from "pg";
import { hashPassword } from "./password";
import { rangesOverlap, todayInIsrael } from "./dates";
import { equipment } from "./equipment";
import { withClient } from "./postgres";
import type { Db, Kashrut, Loan, LoanStatus, Product, PublicProduct, Settings } from "./types";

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
  area: "כרםרעים",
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

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  gemach_name text NOT NULL,
  dedication text NOT NULL,
  phone text NOT NULL,
  area text NOT NULL,
  contact_name text NOT NULL,
  usage_note text NOT NULL,
  deposit int NOT NULL,
  paybox_link text NOT NULL,
  admin_password_hash text NOT NULL,
  session_version int NOT NULL
);
CREATE TABLE IF NOT EXISTS products (
  id text PRIMARY KEY,
  name text NOT NULL,
  details text NOT NULL,
  price int NOT NULL,
  kashrut text NOT NULL,
  instructions text NOT NULL,
  available boolean NOT NULL,
  image text,
  created_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS loans (
  id text PRIMARY KEY,
  code text NOT NULL,
  product_id text NOT NULL,
  product_name text NOT NULL,
  price int NOT NULL,
  deposit int NOT NULL,
  borrower_name text NOT NULL,
  borrower_phone text NOT NULL,
  status text NOT NULL,
  reserved_at timestamptz NOT NULL,
  payment_confirmed_at timestamptz,
  picked_up_at timestamptz,
  returned_at timestamptz,
  return_photo text
);
ALTER TABLE loans ADD COLUMN IF NOT EXISTS start_date date;
ALTER TABLE loans ADD COLUMN IF NOT EXISTS end_date date;
CREATE TABLE IF NOT EXISTS borrowers (
  phone text PRIMARY KEY,
  name text NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS photos (
  id text PRIMARY KEY,
  mime text NOT NULL,
  bytes bytea NOT NULL,
  created_at timestamptz NOT NULL
);`;

let schemaReady: Promise<void> | undefined;

function ensureSchema() {
  schemaReady ??= withClient(async (client) => {
    await client.query(SCHEMA);
  }).catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  return schemaReady;
}

function iso(value: Date | string | null) {
  if (!value) return undefined;
  return new Date(value).toISOString();
}

function dateOnly(value: Date | string | null) {
  if (!value) return undefined;
  if (typeof value === "string") return value.slice(0, 10);
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function fillSettings(settings: Settings): Settings {
  return {
    ...gemachDefaults,
    ...settings,
    sessionVersion: settings.sessionVersion ?? 1,
  };
}

async function readJsonFile(): Promise<Db | null> {
  try {
    const raw = await readFile(dbPath, "utf8");
    const db = JSON.parse(raw) as Db;
    db.settings = fillSettings(db.settings);
    return db;
  } catch {
    return null;
  }
}

async function readDb(): Promise<Db> {
  await ensureSchema();
  const loaded = await withClient(loadDb);
  if (loaded) return loaded;
  const db = (await readJsonFile()) ?? seed();
  await writeDb(db);
  return db;
}

async function loadDb(client: PoolClient): Promise<Db | null> {
  const settings = await client.query(`SELECT * FROM settings WHERE id = 1`);
  if (settings.rowCount === 0) return null;
  const row = settings.rows[0];
  const products = await client.query(`SELECT * FROM products ORDER BY created_at ASC, name ASC`);
  const loans = await client.query(`SELECT * FROM loans ORDER BY reserved_at DESC`);
  return {
    settings: fillSettings({
      gemachName: row.gemach_name,
      dedication: row.dedication,
      phone: row.phone,
      area: row.area,
      contactName: row.contact_name,
      usageNote: row.usage_note,
      deposit: row.deposit,
      payboxLink: row.paybox_link,
      adminPasswordHash: row.admin_password_hash,
      sessionVersion: row.session_version,
    }),
    products: products.rows.map((item) => ({
      id: item.id,
      name: item.name,
      details: item.details ?? "",
      price: item.price,
      kashrut: (item.kashrut ?? "") as Kashrut,
      instructions: item.instructions ?? "",
      available: item.available,
      image: item.image ?? undefined,
      createdAt: iso(item.created_at) ?? new Date().toISOString(),
    })),
    loans: loans.rows.map((item) => ({
      id: item.id,
      code: item.code,
      productId: item.product_id,
      productName: item.product_name,
      price: item.price,
      deposit: item.deposit,
      borrowerName: item.borrower_name,
      borrowerPhone: item.borrower_phone,
      status: item.status as LoanStatus,
      startDate: dateOnly(item.start_date) ?? dateOnly(item.reserved_at) ?? todayInIsrael(),
      endDate: dateOnly(item.end_date) ?? dateOnly(item.start_date) ?? dateOnly(item.reserved_at) ?? todayInIsrael(),
      reservedAt: iso(item.reserved_at) ?? new Date().toISOString(),
      paymentConfirmedAt: iso(item.payment_confirmed_at),
      pickedUpAt: iso(item.picked_up_at),
      returnedAt: iso(item.returned_at),
      returnPhoto: item.return_photo ?? undefined,
    })),
  };
}

async function writeDb(db: Db) {
  await ensureSchema();
  await withClient(async (client) => {
    await client.query("BEGIN");
    try {
      await saveDb(client, db);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  });
}

async function saveDb(client: PoolClient, db: Db) {
  const settings = fillSettings(db.settings);
  await client.query(
    `INSERT INTO settings (
      id, gemach_name, dedication, phone, area, contact_name, usage_note,
      deposit, paybox_link, admin_password_hash, session_version
    ) VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    ON CONFLICT (id) DO UPDATE SET
      gemach_name = EXCLUDED.gemach_name,
      dedication = EXCLUDED.dedication,
      phone = EXCLUDED.phone,
      area = EXCLUDED.area,
      contact_name = EXCLUDED.contact_name,
      usage_note = EXCLUDED.usage_note,
      deposit = EXCLUDED.deposit,
      paybox_link = EXCLUDED.paybox_link,
      admin_password_hash = EXCLUDED.admin_password_hash,
      session_version = EXCLUDED.session_version`,
    [
      settings.gemachName,
      settings.dedication,
      settings.phone,
      settings.area,
      settings.contactName,
      settings.usageNote,
      settings.deposit,
      settings.payboxLink,
      settings.adminPasswordHash,
      settings.sessionVersion,
    ],
  );

  const productIds = db.products.map((product) => product.id);
  await client.query(`DELETE FROM products WHERE NOT (id = ANY($1::text[]))`, [productIds]);
  for (const product of db.products) {
    await client.query(
      `INSERT INTO products (
        id, name, details, price, kashrut, instructions, available, image, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        details = EXCLUDED.details,
        price = EXCLUDED.price,
        kashrut = EXCLUDED.kashrut,
        instructions = EXCLUDED.instructions,
        available = EXCLUDED.available,
        image = EXCLUDED.image,
        created_at = EXCLUDED.created_at`,
      [
        product.id,
        product.name,
        product.details ?? "",
        product.price,
        product.kashrut ?? "",
        product.instructions ?? "",
        product.available,
        product.image ?? null,
        product.createdAt,
      ],
    );
  }

  const loanIds = db.loans.map((loan) => loan.id);
  await client.query(`DELETE FROM loans WHERE NOT (id = ANY($1::text[]))`, [loanIds]);
  for (const loan of db.loans) {
    await client.query(
      `INSERT INTO loans (
        id, code, product_id, product_name, price, deposit, borrower_name, borrower_phone,
        status, start_date, end_date, reserved_at, payment_confirmed_at, picked_up_at, returned_at, return_photo
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
      ON CONFLICT (id) DO UPDATE SET
        code = EXCLUDED.code,
        product_id = EXCLUDED.product_id,
        product_name = EXCLUDED.product_name,
        price = EXCLUDED.price,
        deposit = EXCLUDED.deposit,
        borrower_name = EXCLUDED.borrower_name,
        borrower_phone = EXCLUDED.borrower_phone,
        status = EXCLUDED.status,
        start_date = EXCLUDED.start_date,
        end_date = EXCLUDED.end_date,
        reserved_at = EXCLUDED.reserved_at,
        payment_confirmed_at = EXCLUDED.payment_confirmed_at,
        picked_up_at = EXCLUDED.picked_up_at,
        returned_at = EXCLUDED.returned_at,
        return_photo = EXCLUDED.return_photo`,
      [
        loan.id,
        loan.code,
        loan.productId,
        loan.productName,
        loan.price,
        loan.deposit ?? 0,
        loan.borrowerName,
        loan.borrowerPhone,
        loan.status,
        loan.startDate,
        loan.endDate,
        loan.reservedAt,
        loan.paymentConfirmedAt ?? null,
        loan.pickedUpAt ?? null,
        loan.returnedAt ?? null,
        loan.returnPhoto ?? null,
      ],
    );
  }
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

export function openLoans(db: Db, productId: string) {
  return db.loans
    .filter((loan) => loan.productId === productId && ACTIVE.has(loan.status))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export function activeLoan(db: Db, productId: string) {
  return openLoans(db, productId)[0];
}

export function dateClash(db: Db, productId: string, startDate: string, endDate: string) {
  return openLoans(db, productId).find((loan) => rangesOverlap(startDate, endDate, loan.startDate, loan.endDate));
}

export function publicProduct(db: Db, product: Product): PublicProduct {
  const today = todayInIsrael();
  const booked = openLoans(db, product.id).map((loan) => ({
    startDate: loan.startDate,
    endDate: loan.endDate,
  }));
  const covering = openLoans(db, product.id).find((loan) => loan.startDate <= today && today <= loan.endDate);
  if (!product.available) {
    return { ...product, state: "unavailable", canReserve: false, booked };
  }
  if (covering) {
    return { ...product, state: covering.status as PublicProduct["state"], canReserve: true, booked };
  }
  return { ...product, state: "available", canReserve: true, booked };
}

export function makeCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(4);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

const IMAGE_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/pjpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

export async function saveImage(file: File) {
  const extFromName = path.extname(file.name || "").toLowerCase();
  const known = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".heif"];
  const ext = IMAGE_EXT[file.type] || (known.includes(extFromName) ? extFromName : "");
  if (ext === ".heic" || ext === ".heif" || file.type === "image/heic" || file.type === "image/heif") {
    throw new Error("הדפדפן לא מציג תמונות HEIC. שמרו את התמונה כ־JPG או PNG ונסו שוב.");
  }
  if (!ext) {
    throw new Error("יש להעלות קובץ תמונה, JPG או PNG");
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
