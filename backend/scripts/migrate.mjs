import {readFile,readdir} from "node:fs/promises";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {Client} from "pg";
const folder=process.argv[2]??fileURLToPath(new URL("../../database",import.meta.url));
const db=new Client({connectionString:process.env.DATABASE_URL});
await db.connect();
try {
  await db.query("SELECT pg_advisory_lock(182712)");
  await db.query("CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())");
  for(const name of (await readdir(folder)).filter(n=>/^\d+_.*\.sql$/.test(n)).sort()){
    if((await db.query("SELECT 1 FROM schema_migrations WHERE name=$1",[name])).rowCount) continue;
    await db.query("BEGIN");
    try{
      await db.query(await readFile(join(folder,name),"utf8"));
      await db.query("INSERT INTO schema_migrations(name) VALUES($1)",[name]);
      await db.query("COMMIT");
      console.log("Applied",name);
    }catch(error){await db.query("ROLLBACK");throw error;}
  }
}finally{await db.end();}

