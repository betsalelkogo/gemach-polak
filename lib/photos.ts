import { randomUUID } from "crypto";
import { readDb } from "./store";
import { withClient } from "./postgres";

const MIME_BY_EXT: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".heic": "image/heic",
  ".heif": "image/heif",
};

const MAX_BYTES = 4 * 1024 * 1024;

const PRODUCT_TYPE_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/pjpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

export async function saveReturnPhoto(file: File) {
  const ext = extensionOf(file);
  if (!ext) throw new Error("יש להעלות קובץ תמונה");
  if (file.size <= 0) throw new Error("התמונה ריקה");
  if (file.size > MAX_BYTES) throw new Error("התמונה גדולה מ־4 מגה. צלמו שוב מטווח קרוב יותר");
  const mime = file.type.startsWith("image/") ? file.type : MIME_BY_EXT[ext];
  return storePhoto(file, mime);
}

export async function saveProductImage(file: File) {
  const fromName = file.name.includes(".") ? file.name.slice(file.name.lastIndexOf(".")).toLowerCase() : "";
  if (fromName === ".heic" || fromName === ".heif" || file.type === "image/heic" || file.type === "image/heif") {
    throw new Error("הדפדפן לא מציג תמונות HEIC. שמרו את התמונה כ־JPG או PNG ונסו שוב.");
  }
  const ext = PRODUCT_TYPE_EXT[file.type] || (MIME_BY_EXT[fromName] ? fromName : "");
  if (!ext || !MIME_BY_EXT[ext]) throw new Error("יש להעלות קובץ תמונה, JPG או PNG");
  if (file.size <= 0) throw new Error("התמונה ריקה");
  if (file.size > MAX_BYTES) throw new Error("התמונה גדולה מ־4 מגה");
  return storePhoto(file, MIME_BY_EXT[ext]);
}

async function storePhoto(file: File, mime: string) {
  const id = randomUUID();
  const bytes = Buffer.from(await file.arrayBuffer());
  await readDb();
  await withClient((client) =>
    client.query(`INSERT INTO photos (id, mime, bytes, created_at) VALUES ($1, $2, $3, NOW())`, [id, mime, bytes]),
  );
  return `/api/photos/${id}`;
}

function extensionOf(file: File) {
  const fromName = file.name.includes(".") ? file.name.slice(file.name.lastIndexOf(".")).toLowerCase() : "";
  if (MIME_BY_EXT[fromName]) return fromName;
  const fromType = Object.entries(MIME_BY_EXT).find(([, mime]) => mime === file.type);
  if (fromType) return fromType[0];
  if (file.type.startsWith("image/")) return ".jpg";
  return "";
}
