import { isAdminRequest, jsonError } from "@/lib/auth";
import { saveProductImage } from "@/lib/photos";
import { activeLoan, withDb } from "@/lib/store";
import type { Kashrut } from "@/lib/types";

const KASHRUT = new Set<Kashrut>(["", "בשרי", "חלבי", "פרווה"]);

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  if (!(await isAdminRequest())) return jsonError("נדרשת כניסת מנהל", 401);
  const { id } = await ctx.params;
  const form = await req.formData();
  const name = String(form.get("name") ?? "").trim();
  const details = String(form.get("details") ?? "").trim();
  const price = Number(String(form.get("price") ?? "").replace(",", "."));
  const available = String(form.get("available") ?? "true") !== "false";
  if (name.length < 2) return jsonError("צריך שם למוצר", 400);
  if (!Number.isFinite(price) || price < 0) return jsonError("צריך מחיר תקין", 400);

  let nextImage: string | undefined;
  const file = form.get("image");
  if (file instanceof File && file.size > 0) {
    try {
      nextImage = await saveProductImage(file);
    } catch (error) {
      return jsonError(error instanceof Error ? error.message : "העלאת התמונה נכשלה", 400);
    }
  }

  try {
    const product = await withDb((db) => {
      const found = db.products.find((item) => item.id === id);
      if (!found) throw new Error("המוצר לא נמצא");
      found.name = name;
      found.details = details;
      found.price = Math.round(price);
      found.kashrut ??= "";
      found.instructions ??= "";
      if (form.has("kashrut")) {
        const next = String(form.get("kashrut") ?? "").trim() as Kashrut;
        found.kashrut = KASHRUT.has(next) ? next : "";
      }
      if (form.has("instructions")) found.instructions = String(form.get("instructions") ?? "").trim();
      if (form.has("available")) found.available = available;
      if (nextImage) found.image = nextImage;
      return found;
    });
    return Response.json({ product });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "העדכון נכשל", 404);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  if (!(await isAdminRequest())) return jsonError("נדרשת כניסת מנהל", 401);
  const { id } = await ctx.params;
  try {
    await withDb((db) => {
      if (activeLoan(db, id)) throw new Error("אי אפשר למחוק מוצר שיש עליו השאלה פתוחה");
      const before = db.products.length;
      db.products = db.products.filter((item) => item.id !== id);
      if (db.products.length === before) throw new Error("המוצר לא נמצא");
    });
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "המחיקה נכשלה", 400);
  }
}
