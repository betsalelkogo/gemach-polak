import { jsonError } from "@/lib/auth";
import { isValidPhone, normalizePhone } from "@/lib/labels";
import { withClient } from "@/lib/postgres";
import { readDb } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { name?: string; phone?: string } | null;
  const name = body?.name?.trim() ?? "";
  const phone = normalizePhone(body?.phone ?? "");
  if (name.length < 2) return jsonError("צריך למלא שם", 400);
  if (!isValidPhone(phone)) return jsonError("צריך מספר טלפון ישראלי תקין", 400);
  await readDb();
  await withClient((client) =>
    client.query(
      `INSERT INTO borrowers (phone, name, created_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (phone) DO UPDATE SET name = EXCLUDED.name`,
      [phone, name],
    ),
  );
  return Response.json({ borrower: { name, phone } });
}
