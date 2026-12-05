import pg from "pg";

export const pool = new pg.Pool({connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3000});
pool.on("error", () => console.error(JSON.stringify({event:"database_idle_connection_error"})));

export class Problem extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function transaction<T>(work: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const result = await work(db);
    await db.query("COMMIT");
    return result;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally { db.release(); }
}

export async function processing(path: string, body: unknown) {
  const host = process.env.ANALYTICS_URL ?? "http://127.0.0.1:12812";
  let response: Response;
  try {
    response = await fetch(host + path, {
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify(body), signal:AbortSignal.timeout(4000)
    });
  } catch {
    throw new Problem(503, "Processing service unavailable");
  }
  if (!response.ok) throw new Problem(response.status === 422 ? 422 : 503, "Processing service could not evaluate the request");
  return response.json();
}

