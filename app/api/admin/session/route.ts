import { isAdminRequest } from "@/lib/auth";
import { viewDb } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdminRequest())) return Response.json({ ok: false });
  const db = await viewDb((current) => current);
  const pending = db.loans.filter((loan) => loan.status === "pending_payment").length;
  return Response.json({
    ok: true,
    gemachName: db.settings.gemachName,
    pending,
  });
}
