import { jsonError } from "@/lib/auth";
import { normalizePhone } from "@/lib/labels";
import { withDb } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { loanId?: string; phone?: string } | null;
  const loanId = body?.loanId ?? "";
  const phone = normalizePhone(body?.phone ?? "");
  if (!loanId || phone.length < 9) return jsonError("חסרים פרטים", 400);

  try {
    const loan = await withDb((db) => {
      const found = db.loans.find((item) => item.id === loanId && item.borrowerPhone === phone);
      if (!found) throw new Error("השריון לא נמצא אצלכם");
      if (found.status !== "payment_confirmed") {
        throw new Error("אפשר לקחת רק אחרי שהמנהל אישר שהתשלום בפייבוקס התקבל");
      }
      found.status = "borrowed";
      found.pickedUpAt = new Date().toISOString();
      return { id: found.id, productName: found.productName, status: found.status };
    });
    return Response.json({ loan });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "הלקיחה נכשלה", 400);
  }
}
