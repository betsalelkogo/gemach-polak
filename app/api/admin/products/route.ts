import { isAdminRequest, jsonError } from "@/lib/auth";
import { saveProductImage } from "@/lib/photos";
import { presentSettings, viewDb, withDb } from "@/lib/store";
import type { Kashrut } from "@/lib/types";

const KASHRUT = new Set<Kashrut>(["", "בשרי", "חלבי", "פרווה"]);

function readKashrut(value: FormDataEntryValue | null): Kashrut {
  const text = String(value ?? "").trim() as Kashrut;
  return KASHRUT.has(text) ? text : "";
}

export const dynamic = "force-dynamic";

function parsePrice(value: FormDataEntryValue | null) {
  const price = Number(String(value ?? "").replace(",", "."));
  if (!Number.isFinite(price) || price < 0) return null;
  return Math.round(price);
}

export async function POST(req: Request) {
  if (!(await isAdminRequest())) return jsonError("נדרשת כניסת מנהל", 401);
  const form = await req.formData();
  const name = String(form.get("name") ?? "").trim();
  const details = String(form.get("details") ?? "").trim();
  const price = parsePrice(form.get("price"));
  const available = String(form.get("available") ?? "true") !== "false";
  if (name.length < 2) return jsonError("צריך שם למוצר", 400);
  if (price === null) return jsonError("צריך מחיר תקין", 400);

  let image: string | undefined;
  const file = form.get("image");
  if (file instanceof File && file.size > 0) {
    try {
      image = await saveProductImage(file);
    } catch (error) {
      return jsonError(error instanceof Error ? error.message : "העלאת התמונה נכשלה", 400);
    }
  }

  const product = await withDb((db) => {
    const created = {
      id: crypto.randomUUID(),
      name,
      details,
      price,
      kashrut: readKashrut(form.get("kashrut")),
      instructions: String(form.get("instructions") ?? "").trim(),
      available,
      image,
      createdAt: new Date().toISOString(),
    };
    db.products.unshift(created);
    return created;
  });
  return Response.json({ product });
}

export async function GET() {
  if (!(await isAdminRequest())) return jsonError("נדרשת כניסת מנהל", 401);
  const payload = await viewDb((db) => ({
    products: db.products,
    loans: db.loans,
    settings: presentSettings(db.settings),
  }));
  return Response.json(payload);
}
