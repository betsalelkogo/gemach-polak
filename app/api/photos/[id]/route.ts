import { withClient } from "@/lib/postgres";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const found = await withClient(async (client) => {
    const result = await client.query(`SELECT mime, bytes FROM photos WHERE id = $1`, [id]);
    return result.rows[0] as { mime: string; bytes: Buffer } | undefined;
  });
  if (!found) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(found.bytes), {
    headers: {
      "Content-Type": found.mime || "image/jpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
