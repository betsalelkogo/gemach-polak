import { isAdminRequest, jsonError } from "@/lib/auth";
import { todayInIsrael } from "@/lib/dates";
import { withDb } from "@/lib/store";
import type { LoanStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const transitions: Record<string, { from: LoanStatus; to: LoanStatus; stamp: "paymentConfirmedAt" | "pickedUpAt" }> = {
  confirm_payment: { from: "pending_payment", to: "payment_confirmed", stamp: "paymentConfirmedAt" },
  pickup: { from: "payment_confirmed", to: "borrowed", stamp: "pickedUpAt" },
};

export async function PATCH(req: Request, ctx: Ctx) {
  if (!(await isAdminRequest())) return jsonError("נדרשת כניסת מנהל", 401);
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => null)) as { action?: string } | null;
  const action = body?.action;

  try {
    const loan = await withDb((db) => {
      const found = db.loans.find((item) => item.id === id);
      if (!found) throw new Error("ההשאלה לא נמצאה");
      if (action === "cancel") {
        if (found.status !== "pending_payment" && found.status !== "payment_confirmed") {
          throw new Error("אפשר לבטל רק שריון שעוד לא נלקח");
        }
        found.status = "cancelled";
        return found;
      }
      if (action === "return") {
        if (found.status !== "borrowed") {
          throw new Error("אפשר לסמן החזרה רק אחרי שהמוצר נמסר");
        }
        found.status = "returned";
        found.returnedAt = new Date().toISOString();
        const today = todayInIsrael();
        if (found.endDate > today) found.endDate = today;
        return found;
      }
      const step = action ? transitions[action] : undefined;
      if (!step) throw new Error("פעולה לא מוכרת");
      if (found.status !== step.from) {
        if (action === "pickup") {
          throw new Error("אי אפשר למסור את המוצר לפני אישור שהתשלום בפייבוקס התקבל");
        }
        throw new Error("אי אפשר לבצע את הפעולה במצב הנוכחי");
      }
      found.status = step.to;
      found[step.stamp] = new Date().toISOString();
      return found;
    });
    return Response.json({ loan });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "הפעולה נכשלה", 400);
  }
}
