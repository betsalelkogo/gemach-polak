import { viewDb, publicProduct } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const products = await viewDb((db) =>
    db.products
      .map((product) => publicProduct(db, product))
      .sort((a, b) => Number(b.canReserve) - Number(a.canReserve)),
  );
  return Response.json({ products });
}
