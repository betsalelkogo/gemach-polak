import { jsonError } from "@/lib/auth";
import { normalizePhone } from "@/lib/labels";
import { viewDb } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const phone = normalizePhone(new URL(req.url).searchParams.get("phone") ?? "");
  if (phone.length < 9) return jsonError("צריך מספר טלפון", 400);
  const loans = await viewDb((db) =>
    db.loans
      .filter((loan) => loan.borrowerPhone === phone && loan.status !== "cancelled")
      .map((loan) => ({
        id: loan.id,
        code: loan.code,
        productName: loan.productName,
        price: loan.price,
        deposit: loan.deposit,
        status: loan.status,
        startDate: loan.startDate,
        endDate: loan.endDate,
        reservedAt: loan.reservedAt,
        pickedUpAt: loan.pickedUpAt,
        returnedAt: loan.returnedAt,
        returnPhoto: loan.returnPhoto,
      })),
  );
  return Response.json({ loans });
}
