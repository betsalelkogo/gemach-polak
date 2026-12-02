import pg from "pg";

const { Pool } = pg;
pg.types.setTypeParser(1082, (value) => value);

let pool: pg.Pool | undefined;

export function getPool() {
  const connectionString = process.env.NEON_DB;
  if (!connectionString) {
    throw new Error("NEON_DB is not set");
  }
  if (!pool) {
    pool = new Pool({ connectionString });
  }
  return pool;
}

export async function withClient<T>(run: (client: pg.PoolClient) => Promise<T>) {
  const client = await getPool().connect();
  try {
    return await run(client);
  } finally {
    client.release();
  }
}
