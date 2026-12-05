import {randomUUID,createHmac,timingSafeEqual} from "node:crypto";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import {rateLimit} from "express-rate-limit";
import swagger from "swagger-ui-express";
import {z,ZodError} from "zod";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {auth,identify,requireRole,roles} from "./auth.js";
import {insurance,actorOf,idOf,mutation,notes,page} from "./insurance.js";
import {claims} from "./claims.js";
import {pool,processing,Problem} from "./db.js";

export const app=express();
app.disable("x-powered-by");
app.use(helmet({contentSecurityPolicy:false}));
app.use(cors({origin:process.env.PORTAL_ORIGIN??"http://localhost:12312",allowedHeaders:["Authorization","Content-Type","Idempotency-Key"],exposedHeaders:["X-Request-Id"]}));
app.use((req,res,next)=>{
  const requestId=randomUUID();
  res.locals.requestId=requestId;
  res.set("X-Request-Id",requestId);
  const started=Date.now();
  res.on("finish",()=>console.log(JSON.stringify({requestId,method:req.method,status:res.statusCode,durationMs:Date.now()-started})));
  next();
});
app.get("/health",(_req,res)=>res.json({status:"ok"}));
app.get("/ready",async(_req,res)=>{await pool.query("SELECT 1");res.json({status:"ready"});});
const spec=JSON.parse(readFileSync(new URL("../openapi.json",import.meta.url),"utf8"));
app.get("/openapi.json",(_req,res)=>res.json(spec));
app.use("/docs",swagger.serve,swagger.setup(spec));
app.post("/api/v1/webhooks/payment",express.raw({type:"application/json",limit:"20kb"}),async(req,res)=>{
  const signature=req.get("x-signature")??"";
  const secret=process.env.WEBHOOK_SECRET??"";
  const time=req.get("x-timestamp")??"";
  if(secret.length<32 || !Buffer.isBuffer(req.body) || !/^\d{10}$/.test(time) || Math.abs(Date.now()/1000-Number(time))>300 || !/^[a-f0-9]{64}$/.test(signature))
    throw new Problem(401,"Invalid webhook signature");
  const expected=createHmac("sha256",secret).update(time+".").update(req.body).digest();
  if(!timingSafeEqual(Buffer.from(signature,"hex"),expected)) throw new Problem(401,"Invalid webhook signature");
  let payload:unknown;
  try {payload=JSON.parse(req.body.toString("utf8"));} catch {throw new Problem(400,"Invalid webhook JSON");}
  const data=z.object({id:z.string().min(8).max(100),status:z.enum(["success","failure"])}).parse(payload);
  const result=await pool.query("INSERT INTO integration_events(id,provider,payload) VALUES($1,'payment-webhook',$2) ON CONFLICT DO NOTHING",["payment:"+data.id,data]);
  res.json({data:{recorded:result.rowCount===1}});
});
app.use(express.json({limit:"7mb"}));
const throttled:express.RequestHandler=(_req,_res,next)=>next(new Problem(429,"Too many requests. Retry shortly."));
app.use("/api/v1/auth",rateLimit({windowMs:60000,limit:60,handler:throttled}),auth);
const api=express.Router();
api.use(rateLimit({windowMs:60000,limit:300,handler:throttled}));
api.use(async(req,res,next)=>{res.locals.actor=await identify(req);next();});
api.get("/me",(_req,res)=>{const {session,...identity}=actorOf(res);res.json({data:identity});});
api.use(insurance,claims);
api.get("/notifications",async(req,res)=>page(req,res,"SELECT id,message,delivered_at,created_at FROM notifications WHERE user_id=$1",[actorOf(res).id]));
api.get("/users",async(req,res)=>{
  requireRole(actorOf(res),["admin"]);
  await page(req,res,"SELECT id,name,email,role,created_at FROM users");
});
api.post("/users/:id/role",async(req,res)=>{
  const id=idOf(req);const {role}=z.object({role:z.enum(roles)}).parse(req.body);
  await mutation(req,res,"user_role_changed",async(db,user)=>{
    requireRole(user,["admin"]);
    if(id===user.id) throw new Problem(409,"Administrators cannot change their own role");
    const {rows:[record]}=await db.query("UPDATE users SET role=$2 WHERE id=$1 RETURNING id,role",[id,role]);
    if(!record) throw new Problem(404,"User was not found");
    if(role==="policyholder") await db.query("INSERT INTO customers(id) VALUES($1) ON CONFLICT DO NOTHING",[id]);
    await db.query("DELETE FROM sessions WHERE user_id=$1",[id]);
    return record;
  });
});
api.get("/audit",async(req,res)=>{
  requireRole(actorOf(res),["admin"]);
  await page(req,res,"SELECT * FROM audit_logs");
});
api.get("/jobs",async(req,res)=>{
  requireRole(actorOf(res),["admin"]);
  await page(req,res,`SELECT *,available_at AS created_at FROM background_jobs`);
});
api.post("/jobs/:id/retry",async(req,res)=>{
  const id=idOf(req);
  await mutation(req,res,"job_retried",async(db,user)=>{
    requireRole(user,["admin"]);
    const {rows:[job]}=await db.query("UPDATE background_jobs SET status='QUEUED',attempts=0,available_at=now() WHERE id=$1 AND status='FAILED' RETURNING id,status",[id]);
    if(!job) throw new Problem(409,"Job is missing or is not failed");
    return job;
  });
});
api.get("/integrations",async(req,res)=>{
  requireRole(actorOf(res),["admin"]);
  await page(req,res,"SELECT * FROM integration_events WHERE provider<>'reset-inbox'");
});
api.post("/integrations/identity",async(req,res)=>{
  const {reference,outcome}=z.object({reference:z.string().regex(/^SYN-[A-Z0-9-]{3,40}$/),outcome:z.enum(["verified","failed","pending"])}).parse(req.body);
  await mutation(req,res,"identity_simulated",async(db,user)=>{
    requireRole(user,["admin","agent"]);
    const {rows:[event]}=await db.query("INSERT INTO integration_events VALUES(gen_random_uuid()::text,'identity-sandbox',$1,now()) RETURNING *",[{reference,outcome}]);
    return event;
  });
});
api.get("/incidents",async(req,res)=>{
  requireRole(actorOf(res),["admin"]);
  await page(req,res,"SELECT * FROM incident_reports");
});
api.post("/incidents",async(req,res)=>{
  const input=z.object({summary:notes,findings:notes}).parse(req.body);
  await mutation(req,res,"incident_recorded",async(db,user)=>{
    requireRole(user,["admin"]);
    const {rows:[record]}=await db.query("INSERT INTO incident_reports(actor_id,summary,findings) VALUES($1,$2,$3) RETURNING *",[user.id,input.summary,input.findings]);
    return record;
  },201);
});
api.get("/analytics",async(_req,res)=>{
  requireRole(actorOf(res),["admin","finance"]);
  const {rows}=await pool.query(`SELECT c.id,c.customer_id AS customer,p.name AS product,cu.region,c.status,c.incident::text,
    c.created_at AS submitted,c.decided_at AS decided,c.amount,COALESCE(pay.amount,0)::text AS paid
    FROM claims c JOIN customers cu ON cu.id=c.customer_id JOIN policy_versions v ON v.id=c.policy_version_id
    JOIN policies po ON po.id=v.policy_id JOIN quotes q ON q.id=po.quote_id JOIN product_versions pv ON pv.id=q.product_version_id
    JOIN products p ON p.id=pv.product_id LEFT JOIN settlements s ON s.claim_id=c.id LEFT JOIN payments pay ON pay.settlement_id=s.id
    ORDER BY c.created_at DESC LIMIT 10000`);
  res.json({data:await processing("/v1/analytics",rows)});
});
app.use("/api/v1",api);
app.use((_req,_res,next)=>next(new Problem(404,"Endpoint was not found")));
const errors:express.ErrorRequestHandler=(error,_req,res,_next)=>{
  const databaseCode=error?.code;
  let status=500,message="The operation could not be completed";
  if(error instanceof Problem) ({status,message}=error);
  else if(error instanceof ZodError) {status=422;message=error.issues.map(issue=>issue.path.join(".")+" "+issue.message).join("; ");}
  else if(databaseCode==="23505") {status=409;message="This record already exists";}
  else if(databaseCode==="23514" || databaseCode==="23503") {status=422;message="The request violates a data constraint";}
  else if(["ECONNREFUSED","57P01","53300"].includes(databaseCode)) {status=503;message="Database unavailable";}
  else if(error?.type==="entity.too.large") {status=413;message="Request is too large";}
  else if(error?.type==="entity.parse.failed") {status=400;message="Invalid JSON";}
  res.status(status).json({error:{message,requestId:res.locals.requestId}});
};
app.use(errors);
if(process.argv[1] && fileURLToPath(import.meta.url)===process.argv[1]) {
  const server=app.listen(Number(process.env.PORT??12412),process.env.BIND_HOST??"127.0.0.1");
  for(const signal of ["SIGINT","SIGTERM"]) process.once(signal,()=>server.close(()=>void pool.end()));
}

