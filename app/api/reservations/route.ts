import { isValidPhone, normalizePhone } from "@/lib/labels";
import { MAX_LOAN_DAYS, daysInclusive, formatRange, isDateOnly, todayInIsrael } from "@/lib/dates";
import { dateClash, makeCode, withDb } from "@/lib/store";
import { jsonError } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as {
    productId?: string;
    name?: string;
    phone?: string;
    startDate?: string;
    endDate?: string;
    waiver?: boolean;
  } | null;
  const name = body?.name?.trim() ?? "";
  const phone = normalizePhone(body?.phone ?? "");
  const startDate = body?.startDate ?? "";
  const endDate = body?.endDate ?? "";
  if (body?.waiver !== true) return jsonError("צריך לאשר את הסרת האחריות", 400);
  if (name.length < 2) return jsonError("צריך למלא שם מלא", 400);
  if (!isValidPhone(phone)) return jsonError("צריך מספר טלפון ישראלי תקין", 400);
  if (!body?.productId) return jsonError("חסר פריט", 400);
  if (!isDateOnly(startDate) || !isDateOnly(endDate) || endDate < startDate) {
    return jsonError("צריך לבחור תאריך התחלה וסיום", 400);
  }
  if (startDate < todayInIsrael()) return jsonError("אי אפשר לשריין תאריך שכבר עבר", 400);
  if (daysInclusive(startDate, endDate) > MAX_LOAN_DAYS) {
    return jsonError(`אפשר לשריין עד ${MAX_LOAN_DAYS} ימים, כדי שהפריט יחזור להשאלה`, 400);
  }

  try {
    const result = await withDb((db) => {
      const product = db.products.find((item) => item.id === body.productId);
      if (!product || !product.available) {
        throw new Error("הפריט לא זמין לשריון");
      }
      const clash = dateClash(db, product.id, startDate, endDate);
      if (clash) {
        throw new Error(`התאריכים ${formatRange(startDate, endDate)} כבר תפוסים. בחרו טווח אחר.`);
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
        startDate,
        endDate,
        reservedAt: new Date().toISOString(),
      };
      db.loans.unshift(created);
      return {
        loan: {
          id: created.id,
          code: created.code,
          productName: created.productName,
          price: created.price,
          deposit: created.deposit,
          startDate: created.startDate,
          endDate: created.endDate,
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
