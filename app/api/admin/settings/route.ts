import { isAdminRequest, jsonError, setAdminCookie } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { presentSettings, withDb } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request) {
  if (!(await isAdminRequest())) return jsonError("נדרשת כניסת מנהל", 401);
  const body = (await req.json().catch(() => null)) as {
    gemachName?: string;
    dedication?: string;
    phone?: string;
    area?: string;
    contactName?: string;
    usageNote?: string;
    deposit?: number;
    payboxLink?: string;
    currentPassword?: string;
    newPassword?: string;
  } | null;
  const gemachName = body?.gemachName?.trim() ?? "";
  const payboxLink = body?.payboxLink?.trim() ?? "";
  if (gemachName.length < 2) return jsonError("צריך שם לגמח", 400);
  if (payboxLink && !/^https?:\/\/\S+$/i.test(payboxLink)) {
    return jsonError("קישור פייבוקס צריך להתחיל ב־http או https", 400);
  }

  try {
    const settings = await withDb((db) => {
      if (!body?.currentPassword || !verifyPassword(body.currentPassword, db.settings.adminPasswordHash)) {
        throw new Error("הסיסמה הנוכחית שגויה");
      }
      db.settings.gemachName = gemachName;
      db.settings.dedication = body?.dedication?.trim() || db.settings.dedication;
      db.settings.phone = body?.phone?.replace(/\D/g, "") || db.settings.phone;
      db.settings.area = body?.area?.trim() || db.settings.area;
      db.settings.contactName = body?.contactName?.trim() || db.settings.contactName;
      db.settings.usageNote = body?.usageNote?.trim() || db.settings.usageNote;
      if (body?.deposit !== undefined && Number.isFinite(Number(body.deposit)) && Number(body.deposit) >= 0) {
        db.settings.deposit = Math.round(Number(body.deposit));
      }
      db.settings.payboxLink = payboxLink;
      if (body.newPassword) {
        if (body.newPassword.length < 4) throw new Error("סיסמה חדשה קצרה מדי");
        db.settings.adminPasswordHash = hashPassword(body.newPassword);
        db.settings.sessionVersion += 1;
      }
      return {
        ...presentSettings(db.settings),
        sessionVersion: db.settings.sessionVersion,
      };
    });
    const { sessionVersion, ...publicSettings } = settings;
    await setAdminCookie(sessionVersion);
    return Response.json(publicSettings);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "השמירה נכשלה", 400);
  }
}
