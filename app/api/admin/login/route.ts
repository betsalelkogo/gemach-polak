import { jsonError, setAdminCookie } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import { viewDb } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { password?: string } | null;
  let db;
  try {
    db = await viewDb((current) => current);
  } catch {
    return jsonError("האתר לא מחובר למסד הנתונים. צריך להגדיר NEON_DB ב־Vercel", 500);
  }
  if (!body?.password || !verifyPassword(body.password, db.settings.adminPasswordHash)) {
    return jsonError("סיסמה שגויה", 401);
  }
  await setAdminCookie(db.settings.sessionVersion);
  return Response.json({ ok: true, gemachName: db.settings.gemachName });
}
