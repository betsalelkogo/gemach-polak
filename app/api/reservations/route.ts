import { isValidPhone, normalizePhone } from "@/lib/labels";
import { activeLoan, makeCode, withDb } from "@/lib/store";
import { jsonError } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as {
    productId?: string;
    name?: string;
    phone?: string;
  } | null;
  const name = body?.name?.trim() ?? "";
  const phone = normalizePhone(body?.phone ?? "");
  if (name.length < 2) return jsonError("צריך למלא שם מלא", 400);
  if (!isValidPhone(phone)) return jsonError("צריך מספר טלפון ישראלי תקין", 400);
  if (!body?.productId) return jsonError("חסר פריט", 400);

  try {
    const result = await withDb((db) => {
      const product = db.products.find((item) => item.id === body.productId);
      if (!product || !product.available || activeLoan(db, product.id)) {
        throw new Error("הפריט לא זמין לשריון");
      }
      const created = {
        id: crypto.randomUUID(),
        code: makeCode(),
        productId: product.id,
        productName: product.name,
        price: product.price,
        deposit: db.settings.deposit,
        borrowerName: name,
        borrowerPhone: phone,
        status: "pending_payment" as const,
        reservedAt: new Date().toISOString(),
      };
      db.loans.unshift(created);
      return {
        loan: {
          code: created.code,
          productName: created.productName,
          price: created.price,
          deposit: created.deposit,
          status: created.status,
        },
        payboxLink: db.settings.payboxLink,
      };
    });
    return Response.json(result);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "השריון נכשל", 409);
  }
}
