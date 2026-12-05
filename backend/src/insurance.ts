import {Router, type Request, type Response} from "express";
import {z} from "zod";
import type {PoolClient} from "pg";
import {audit,digest,hashPassword,requireRole,type Actor,type Role} from "./auth.js";
import {pool,processing,Problem,transaction} from "./db.js";

export const uuid=z.string().uuid();
export const short=z.string().trim().min(2).max(150);
export const notes=z.string().trim().min(5).max(2000);
export const money=z.string().regex(/^\d{1,10}(\.\d{1,2})?$/);
const day=z.string().date();
export const actorOf=(res:Response):Actor=>res.locals.actor;
export const idOf=(req:Request)=>uuid.parse(req.params.id);
export const today=()=>new Date().toISOString().slice(0,10);

export async function mutation(req:Request,res:Response,action:string,work:(db:PoolClient,user:Actor)=>Promise<Record<string,unknown>>,status=200) {
  const actor=actorOf(res);
  const key=z.string().min(8).max(120).optional().parse(req.get("Idempotency-Key"));
  const fingerprint=digest(JSON.stringify([req.method,req.path,req.body]));
  const data=await transaction(async db=>{
    if(key) {
      await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[actor.id+":"+key]);
      const {rows:[previous]}=await db.query("SELECT fingerprint,response FROM idempotency_keys WHERE actor_id=$1 AND key=$2",[actor.id,key]);
      if(previous) {
        if(previous.fingerprint!==fingerprint) throw new Problem(409,"Idempotency key already used for another request");
        return previous.response;
      }
    }
    const result=await work(db,actor);
    await audit(db,actor.id,action,typeof result.id==="string"?result.id:null,res.locals.requestId);
    if(key) await db.query("INSERT INTO idempotency_keys VALUES($1,$2,$3,$4,now())",[actor.id,key,fingerprint,result]);
    return result;
  });
  res.status(status).json({data});
}

export async function notify(db:PoolClient,userId:string,message:string) {
  await db.query("WITH n AS (INSERT INTO notifications(user_id,message) VALUES($1,$2) RETURNING id) INSERT INTO background_jobs(notification_id) SELECT id FROM n",[userId,message]);
}
export async function page(req:Request,res:Response,sql:string,params:unknown[]=[]) {
  const query=z.object({page:z.coerce.number().int().min(1).max(10000).default(1),limit:z.coerce.number().int().min(1).max(100).default(20),
    search:z.string().max(100).default(""),status:z.string().max(40).default(""),sort:z.enum(["newest","oldest"]).default("newest")}).parse(req.query);
  const index=params.length;
  const result=await pool.query(
    "SELECT result.*,count(*) OVER()::int AS total FROM ("+sql+") result WHERE ($"+(index+1)+"='' OR to_jsonb(result)::text ILIKE '%'||$"+(index+1)+"||'%') AND ($"+(index+2)+"='' OR to_jsonb(result)->>'status'=$"+(index+2)+") "+
    "ORDER BY result.created_at "+(query.sort==="newest"?"DESC":"ASC")+",result.id LIMIT $"+(index+3)+" OFFSET $"+(index+4),
    [...params,query.search,query.status,query.limit,(query.page-1)*query.limit]);
  res.json({data:result.rows.map(({total,...row})=>row),meta:{page:query.page,limit:query.limit,total:result.rows[0]?.total??0}});
}

async function customerScope(db:Pick<PoolClient,"query">,actor:Actor,customer:string,staff:Role[]=[]) {
  if(actor.role==="policyholder" && actor.id===customer || staff.includes(actor.role)) return;
  if(actor.role==="agent" && (await db.query("SELECT 1 FROM customers WHERE id=$1 AND agent_id=$2",[customer,actor.id])).rowCount) return;
  throw new Problem(404,"Record was not found");
}

export const insurance=Router();
insurance.get("/products",async(req,res)=>page(req,res,`
 SELECT p.id,p.name,p.description,v.id AS version_id,v.version,v.rule_version,v.base,v.coverage_limit,v.deductible,v.exclusions,
 '2000-01-01'::timestamptz AS created_at FROM products p JOIN LATERAL
 (SELECT * FROM product_versions WHERE product_id=p.id ORDER BY version DESC LIMIT 1) v ON true WHERE p.active`));
insurance.post("/products",async(req,res)=>{
  const input=z.object({name:short,description:notes,base:money,limit:money,deductible:money,exclusions:z.array(short).max(20).default([])}).parse(req.body);
  await mutation(req,res,"product_version_created",async(db,user)=>{
    requireRole(user,["admin"]);
    const {rows:[product]}=await db.query("INSERT INTO products(name,description) VALUES($1,$2) ON CONFLICT(name) DO UPDATE SET description=excluded.description RETURNING id",[input.name,input.description]);
    await db.query(`INSERT INTO product_versions(product_id,version,rule_version,base,coverage_limit,deductible,exclusions)
      SELECT $1,COALESCE(max(version),0)+1,'2026.1',$2,$3,$4,$5 FROM product_versions WHERE product_id=$1`,
      [product.id,input.base,input.limit,input.deductible,input.exclusions.map(value=>value.toLowerCase())]);
    return product;
  },201);
});
insurance.get("/customers",async(req,res)=>{
  const user=actorOf(res);requireRole(user,["agent","admin"]);
  await page(req,res,"SELECT u.id,u.name,u.email,u.created_at,c.region FROM customers c JOIN users u ON u.id=c.id WHERE ($1 OR c.agent_id=$2)",[user.role==="admin",user.id]);
});
insurance.post("/customers",async(req,res)=>{
  const input=z.object({name:short,email:z.string().email().max(254).transform(v=>v.toLowerCase()),region:short,
    password:z.string().min(12).max(128)}).parse(req.body);
  // Passwords must never become part of a replayable endpoint's stored request fingerprint.
  const user=actorOf(res); requireRole(user,["agent","admin"]);
  const data=await transaction(async db=>{
    const {rows:[customer]}=await db.query(
      "INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,'policyholder') RETURNING id,name,email",
      [input.name,input.email,hashPassword(input.password)]);
    await db.query("INSERT INTO customers(id,agent_id,region) VALUES($1,$2,$3)",
      [customer.id,user.role==="agent"?user.id:null,input.region]);
    await audit(db,user.id,"customer_created",customer.id,res.locals.requestId);
    return customer;
  });
  res.status(201).json({data});
});
insurance.get("/quotes",async(req,res)=>{
  const user=actorOf(res);requireRole(user,["agent","admin","policyholder","underwriter"]);
  await page(req,res,`SELECT q.*,p.name AS product,u.name AS customer,d.reason AS underwriting_reason,d.created_at AS underwriting_at FROM quotes q
    JOIN product_versions v ON v.id=q.product_version_id JOIN products p ON p.id=v.product_id
    JOIN customers c ON c.id=q.customer_id JOIN users u ON u.id=c.id
    LEFT JOIN underwriting_decisions d ON d.quote_id=q.id
    WHERE ($1 OR q.customer_id=$2 OR ($3 AND c.agent_id=$2))`,
    [["admin","underwriter"].includes(user.role),user.id,user.role==="agent"]);
});
insurance.post("/quotes",async(req,res)=>{
  const input=z.object({productId:uuid,customerId:uuid.optional(),risk:z.enum(["standard","elevated"]).default("standard")}).parse(req.body);
  await mutation(req,res,"quote_created",async(db,user)=>{
    requireRole(user,["agent","policyholder"]);
    const customer=input.customerId??user.id;
    await customerScope(db,user,customer);
    const {rows:[product]}=await db.query("SELECT v.* FROM product_versions v JOIN products p ON p.id=v.product_id WHERE p.id=$1 AND p.active ORDER BY v.version DESC LIMIT 1",[input.productId]);
    if(!product) throw new Problem(404,"Product was not found");
    const breakdown=await processing("/v1/premium",{base:product.base,limit:product.coverage_limit,deductible:product.deductible,risk:input.risk,version:product.rule_version});
    const {rows:[quote]}=await db.query(`INSERT INTO quotes(customer_id,product_version_id,created_by,premium,breakdown,risk,status)
      VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [customer,product.id,user.id,breakdown.total,breakdown,input.risk,input.risk==="elevated"?"PENDING":"READY"]);
    return quote;
  },201);
});
insurance.post("/quotes/:id/underwriting",async(req,res)=>{
  const id=idOf(req);
  const input=z.object({approved:z.boolean(),reason:notes}).parse(req.body);
  await mutation(req,res,"underwriting_decision",async(db,user)=>{
    requireRole(user,["underwriter"]);
    const {rows:[quote]}=await db.query("SELECT * FROM quotes WHERE id=$1 FOR UPDATE",[id]);
    if(!quote) throw new Problem(404,"Quote was not found");
    if(quote.status!=="PENDING") throw new Problem(409,"Quote is outside the underwriting queue");
    await db.query("INSERT INTO underwriting_decisions(quote_id,actor_id,approved,reason) VALUES($1,$2,$3,$4)",[id,user.id,input.approved,input.reason]);
    const status=input.approved?"APPROVED":"REJECTED";
    await db.query("UPDATE quotes SET status=$2 WHERE id=$1",[id,status]);
    await notify(db,quote.customer_id,"Underwriting decision recorded for your quote.");
    return {id,status};
  });
});
insurance.post("/quotes/:id/issue",async(req,res)=>{
  const id=idOf(req);
  const input=z.object({payment:z.enum(["success","failure"]).default("success")}).parse(req.body);
  await mutation(req,res,"policy_issue_attempt",async(db,user)=>{
    requireRole(user,["agent","policyholder"]);
    const {rows:[quote]}=await db.query("SELECT q.*,u.name FROM quotes q JOIN users u ON u.id=q.customer_id WHERE q.id=$1 FOR UPDATE OF q",[id]);
    if(!quote) throw new Problem(404,"Quote was not found");
    await customerScope(db,user,quote.customer_id);
    if(!["READY","APPROVED"].includes(quote.status)) throw new Problem(409,"Quote is ineligible for issuance");
    if(input.payment==="failure") {
      await db.query("INSERT INTO integration_events VALUES(gen_random_uuid()::text,'payment-sandbox',$1,now())",[{quoteId:id,outcome:"failed"}]);
      return {id,status:"PAYMENT_FAILED"};
    }
    const {rows:[policy]}=await db.query("INSERT INTO policies(quote_id,customer_id) VALUES($1,$2) RETURNING *",[id,quote.customer_id]);
    const {rows:[version]}=await db.query(`INSERT INTO policy_versions(policy_id,starts,expires,insured_name)
      VALUES($1,current_date,(current_date+interval '1 year'-interval '1 day')::date,$2) RETURNING id`,[policy.id,quote.name]);
    await db.query("INSERT INTO payments(policy_version_id,amount) VALUES($1,$2)",[version.id,quote.premium]);
    await db.query("UPDATE quotes SET status='ISSUED' WHERE id=$1",[id]);
    await notify(db,quote.customer_id,"Your insurance policy was issued.");
    return {...policy,status:"ACTIVE"};
  });
});
insurance.get("/policies",async(req,res)=>{
  const user=actorOf(res);requireRole(user,["agent","admin","policyholder"]);
  await page(req,res,`SELECT p.*,v.id AS policy_version_id,v.starts::text,v.expires::text,v.insured_name,pr.name AS product,
    CASE WHEN current_date<v.starts THEN 'FUTURE' WHEN current_date>v.expires THEN 'EXPIRED' ELSE 'ACTIVE' END AS status
    FROM policies p JOIN customers c ON c.id=p.customer_id JOIN quotes q ON q.id=p.quote_id JOIN product_versions pv ON pv.id=q.product_version_id
    JOIN products pr ON pr.id=pv.product_id JOIN LATERAL (SELECT * FROM policy_versions WHERE policy_id=p.id AND starts<=current_date ORDER BY starts DESC LIMIT 1) v ON true
    WHERE ($1 OR p.customer_id=$2 OR ($3 AND c.agent_id=$2))`,[user.role==="admin",user.id,user.role==="agent"]);
});
insurance.post("/policies/:id/renew",async(req,res)=>{
  const id=idOf(req);
  await mutation(req,res,"policy_renewed",async(db,user)=>{
    requireRole(user,["agent","policyholder"]);
    const {rows:[policy]}=await db.query("SELECT p.*,q.premium FROM policies p JOIN quotes q ON q.id=p.quote_id WHERE p.id=$1 FOR UPDATE OF p",[id]);
    if(!policy) throw new Problem(404,"Policy was not found");
    await customerScope(db,user,policy.customer_id);
    const {rows:[version]}=await db.query(`INSERT INTO policy_versions(policy_id,starts,expires,insured_name)
      SELECT policy_id,expires+1,(expires+interval '1 year')::date,insured_name FROM
      (SELECT * FROM policy_versions WHERE policy_id=$1 ORDER BY starts DESC LIMIT 1) previous
      WHERE expires BETWEEN current_date-30 AND current_date+30 RETURNING id`,[id]);
    if(!version) throw new Problem(409,"Renewals are available within 30 days of expiry");
    await db.query("INSERT INTO payments(policy_version_id,amount) VALUES($1,$2)",[version.id,policy.premium]);
    await notify(db,policy.customer_id,"Your policy renewal was confirmed.");
    return {id,renewalVersionId:version.id,status:"RENEWED"};
  });
});
insurance.get("/endorsements",async(req,res)=>{
  const user=actorOf(res);requireRole(user,["policyholder","agent","admin"]);
  await page(req,res,`SELECT e.*,p.id AS policy_id FROM endorsements e JOIN policy_versions v ON v.id=e.policy_version_id
   JOIN policies p ON p.id=v.policy_id JOIN customers c ON c.id=p.customer_id WHERE ($1 OR p.customer_id=$2 OR ($3 AND c.agent_id=$2))`,
   [user.role==="admin",user.id,user.role==="agent"]);
});
insurance.post("/policies/:id/endorsements",async(req,res)=>{
  const id=idOf(req);const {name}=z.object({name:short}).parse(req.body);
  await mutation(req,res,"endorsement_requested",async(db,user)=>{
    requireRole(user,["agent","policyholder"]);
    const {rows:[policy]}=await db.query(`SELECT p.customer_id,v.id FROM policies p JOIN policy_versions v ON v.policy_id=p.id WHERE p.id=$1
      AND current_date BETWEEN v.starts AND v.expires FOR UPDATE OF v`,[id]);
    if(!policy) throw new Problem(404,"Active policy was not found");
    await customerScope(db,user,policy.customer_id);
    const {rows:[record]}=await db.query("INSERT INTO endorsements(policy_version_id,requested_name) VALUES($1,$2) RETURNING *",[policy.id,name]);
    return record;
  },201);
});
insurance.post("/endorsements/:id/apply",async(req,res)=>{
  const id=idOf(req);
  await mutation(req,res,"endorsement_applied",async(db,user)=>{
    requireRole(user,["agent","admin"]);
    const {rows:[record]}=await db.query(`SELECT e.*,p.customer_id FROM endorsements e JOIN policy_versions v ON v.id=e.policy_version_id
      JOIN policies p ON p.id=v.policy_id WHERE e.id=$1 FOR UPDATE OF e`,[id]);
    if(!record) throw new Problem(404,"Endorsement was not found");
    await customerScope(db,user,record.customer_id,["admin"]);
    if(record.status!=="REQUESTED") throw new Problem(409,"Endorsement already applied");
    const changed=await db.query("UPDATE policy_versions SET insured_name=$2 WHERE id=$1 AND current_date BETWEEN starts AND expires",[record.policy_version_id,record.requested_name]);
    if(!changed.rowCount) throw new Problem(409,"Policy version is no longer active");
    await db.query("UPDATE endorsements SET status='APPLIED' WHERE id=$1",[id]);
    return {id,status:"APPLIED"};
  });
});

export const claimInput=z.object({policyId:uuid,incident:day,category:short.transform(v=>v.toLowerCase()),description:notes,amount:money.refine(v=>Number(v)>0)});

