import {createClient} from "redis";
import pg from "pg";
import {setTimeout as sleep} from "node:timers/promises";
const db=new pg.Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:3000});
const redis=createClient({url:process.env.REDIS_URL??"redis://127.0.0.1:57379",socket:{reconnectStrategy:false,connectTimeout:2000}});
let running=true;
redis.on("error",()=>console.error(JSON.stringify({event:"redis_unavailable"})));
db.on("error",()=>console.error(JSON.stringify({event:"worker_database_unavailable"})));
for(const signal of ["SIGTERM","SIGINT"])process.once(signal,()=>{running=false;});
async function tick(){
  const client=await db.connect();
  try{
    await client.query("BEGIN");
    const {rows:[job]}=await client.query(`SELECT j.id,j.notification_id,j.attempts FROM background_jobs j
      WHERE j.status='QUEUED' AND j.available_at<=now() ORDER BY j.available_at LIMIT 1 FOR UPDATE SKIP LOCKED`);
    if(job){
      try{
        if(!redis.isOpen)await redis.connect();
        await redis.set("insurecore:notification:"+job.notification_id,"sandbox",{EX:86400,NX:true});
        await client.query("UPDATE notifications SET delivered_at=COALESCE(delivered_at,now()) WHERE id=$1",[job.notification_id]);
        await client.query("UPDATE background_jobs SET status='DELIVERED',attempts=attempts+1 WHERE id=$1",[job.id]);
        console.log(JSON.stringify({event:"sandbox_delivery",jobId:job.id}));
      }catch{
        if(redis.isOpen)await redis.disconnect().catch(()=>undefined);
        await client.query(`UPDATE background_jobs SET attempts=attempts+1,
          status=CASE WHEN attempts>=2 THEN 'FAILED' ELSE 'QUEUED' END,
          available_at=now()+(power(2,attempts+1)*interval '1 second') WHERE id=$1`,[job.id]);
        console.error(JSON.stringify({event:"sandbox_retry",jobId:job.id,attempt:job.attempts+1}));
      }
    }
    await client.query("COMMIT");
  }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
}
while(running){
  try{await tick();}catch{console.error(JSON.stringify({event:"job_poll_failed"}));}
  if(running)await sleep(1500);
}
if(redis.isOpen)await redis.disconnect();
await db.end();

