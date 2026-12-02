import { jsonError } from "@/lib/auth";
import { normalizePhone } from "@/lib/labels";
import { withDb } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { loanId?: string; phone?: string } | null;
  const loanId = body?.loanId ?? "";
  const phone = normalizePhone(body?.phone ?? "");
  if (!loanId || phone.length < 9) return jsonError("חסרים פרטים לביטול", 400);

  try {
    const loan = await withDb((db) => {
      const found = db.loans.find((item) => item.id === loanId && item.borrowerPhone === phone);
      if (!found) throw new Error("לא נמצא שריון למספר הזה");
      if (found.status === "borrowed") {
        throw new Error("הפריט כבר נלקח. אפשר להחזיר אותו עם תמונה, לא לבטל את השריון");
      }
      if (found.status !== "pending_payment" && found.status !== "payment_confirmed") {
        throw new Error("את השריון הזה אי אפשר לבטל");
      }
      found.status = "cancelled";
      return { id: found.id, productName: found.productName, status: found.status };
    });
    return Response.json({ loan });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "הביטול נכשל", 400);
  }
}
