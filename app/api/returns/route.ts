import { jsonError } from "@/lib/auth";
import { todayInIsrael } from "@/lib/dates";
import { normalizePhone } from "@/lib/labels";
import { saveReturnPhoto } from "@/lib/photos";
import { withDb } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const form = await req.formData();
  const loanId = String(form.get("loanId") ?? "");
  const phone = normalizePhone(String(form.get("phone") ?? ""));
  const photo = form.get("photo");
  if (!loanId || !phone) return jsonError("חסרים פרטים", 400);
  if (!(photo instanceof File)) return jsonError("בהחזרה חובה לצלם את המוצר ולהעלות את התמונה", 400);

  let photoUrl: string;
  try {
    photoUrl = await saveReturnPhoto(photo);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "העלאת התמונה נכשלה", 400);
  }

  try {
    const loan = await withDb((db) => {
      const found = db.loans.find((item) => item.id === loanId);
      if (!found || found.borrowerPhone !== phone) throw new Error("לא נמצאה השאלה למספר הזה");
      if (found.status !== "borrowed") {
        throw new Error("אפשר להחזיר רק אחרי שהפריט נלקח ואושר");
      }
      found.status = "returned";
      found.returnedAt = new Date().toISOString();
      found.returnPhoto = photoUrl;
      const today = todayInIsrael();
      if (found.endDate > today) found.endDate = today;
      return {
        id: found.id,
        productName: found.productName,
        returnedAt: found.returnedAt,
        returnPhoto: found.returnPhoto,
      };
    });
    return Response.json({ loan });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "ההחזרה נכשלה", 400);
  }
}
