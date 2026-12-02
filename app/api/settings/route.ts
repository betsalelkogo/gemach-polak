import { presentSettings, viewDb } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const settings = await viewDb((db) => presentSettings(db.settings));
  return Response.json(settings);
}
