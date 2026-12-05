import {Router,type Response} from "express";
import {z} from "zod";
import type {PoolClient} from "pg";
import {audit,digest,requireRole,type Actor} from "./auth.js";
import {pool,processing,Problem} from "./db.js";
import {actorOf,claimInput,idOf,mutation,notes,notify,page,uuid} from "./insurance.js";

export const claims=Router();
function scope(user:Actor,claim:{customer_id:string;officer_id:string|null},allowUnassigned=false) {
  if(user.role==="admin" || user.role==="policyholder" && user.id===claim.customer_id ||
     user.role==="claims" && (claim.officer_id===user.id || allowUnassigned && !claim.officer_id)) return;
  throw new Problem(404,"Claim was not found");
}
async function lock(db:PoolClient,id:string) {
  const {rows:[row]}=await db.query("SELECT * FROM claims WHERE id=$1 FOR UPDATE",[id]);
  if(!row) throw new Problem(404,"Claim was not found");
  return row;
}
function state(claim:{status:string},allowed:string[]) {
  if(!allowed.includes(claim.status)) throw new Problem(409,"Action is unavailable in the current claim state");
}
claims.get("/claims",async(req,res)=>{
  const user=actorOf(res);requireRole(user,["admin","claims","policyholder"]);
  await page(req,res,`SELECT c.*,v.policy_id,p.name AS product,initial.reason AS initial_decision, appeal.reason AS appeal_decision
    FROM claims c JOIN policy_versions v ON v.id=c.policy_version_id
    JOIN policies po ON po.id=v.policy_id JOIN quotes q ON q.id=po.quote_id JOIN product_versions pv ON pv.id=q.product_version_id
    JOIN products p ON p.id=pv.product_id
    LEFT JOIN claim_decisions initial ON initial.claim_id=c.id AND initial.stage='INITIAL'
    LEFT JOIN claim_decisions appeal ON appeal.claim_id=c.id AND appeal.stage='APPEAL'
    WHERE ($1 OR c.customer_id=$2 OR ($3 AND (c.officer_id=$2 OR c.officer_id IS NULL)))`,
    [user.role==="admin",user.id,user.role==="claims"]);
});
claims.post("/claims",async(req,res)=>{
  const input=claimInput.parse(req.body);
  await mutation(req,res,"claim_submitted",async(db,user)=>{
    requireRole(user,["policyholder"]);
    const {rows:[policy]}=await db.query(`SELECT v.id,v.starts::text,v.expires::text,pv.coverage_limit,pv.deductible,pv.exclusions,pv.rule_version
      FROM policies p JOIN policy_versions v ON v.policy_id=p.id JOIN quotes q ON q.id=p.quote_id
      JOIN product_versions pv ON pv.id=q.product_version_id WHERE p.id=$1 AND p.customer_id=$2 AND $3::date BETWEEN v.starts AND v.expires`,[input.policyId,user.id,input.incident]);
    if(!policy) throw new Problem(422,"No eligible policy term was found for the incident date");
    const result=await processing("/v1/eligibility",{start:policy.starts,end:policy.expires,
      incident:input.incident,limit:policy.coverage_limit,deductible:policy.deductible,excluded:policy.exclusions.includes(input.category),
      requested:input.amount,version:policy.rule_version});
    if(!result.eligible) throw new Problem(422,result.reason);
    const {rows:[record]}=await db.query(`INSERT INTO claims(policy_version_id,customer_id,incident,category,description,amount,eligible_payout,status)
      VALUES($1,$2,$3,$4,$5,$6,$7,'SUBMITTED') RETURNING *`,[policy.id,user.id,input.incident,input.category,input.description,input.amount,result.payout]);
    return record;
  },201);
});
claims.get("/claims/:id/evidence",async(req,res)=>{
  const id=idOf(req);
  const {rows:[claim]}=await pool.query("SELECT customer_id,officer_id FROM claims WHERE id=$1",[id]);
  if(!claim) throw new Problem(404,"Claim was not found");
  scope(actorOf(res),claim);
  const {rows}=await pool.query("SELECT id,filename,media_type,digest,verified_by,created_at FROM claim_evidence WHERE claim_id=$1 ORDER BY created_at",[id]);
  res.json({data:rows});
});
claims.post("/claims/:id/evidence",async(req,res)=>{
  const id=idOf(req);
  const input=z.object({filename:z.string().regex(/^[\w. ()-]{1,120}$/),mediaType:z.enum(["application/pdf","image/png","image/jpeg"]),
    content:z.string().min(4).max(6990508).regex(/^[A-Za-z0-9+/]+={0,2}$/)}).parse(req.body);
  const file=Buffer.from(input.content,"base64");
  const signatures={"application/pdf":"255044462d","image/png":"89504e470d0a1a0a","image/jpeg":"ffd8ff"};
  if(file.length>5242880 || file.toString("base64")!==input.content || !file.toString("hex",0,8).startsWith(signatures[input.mediaType]))
    throw new Problem(422,"File does not match the allowed format or size");
  await mutation(req,res,"evidence_uploaded",async(db,user)=>{
    requireRole(user,["policyholder"]);
    const claim=await lock(db,id);scope(user,claim);
    state(claim,["SUBMITTED","UNDER_REVIEW","EVIDENCE_REQUIRED","APPEAL_SUBMITTED"]);
    const {rows:[record]}=await db.query(`INSERT INTO claim_evidence(claim_id,filename,media_type,digest,content)
      VALUES($1,$2,$3,$4,$5) RETURNING id,filename,media_type,digest`,[id,input.filename,input.mediaType,digest(file),file]);
    if(claim.status==="EVIDENCE_REQUIRED") await db.query("UPDATE claims SET status='UNDER_REVIEW' WHERE id=$1",[id]);
    return record;
  },201);
});
claims.get("/evidence/:id",async(req,res)=>{
  const id=idOf(req);const user=actorOf(res);
  const {rows:[file]}=await pool.query(`SELECT e.*,c.customer_id,c.officer_id FROM claim_evidence e JOIN claims c ON c.id=e.claim_id WHERE e.id=$1`,[id]);
  if(!file) throw new Problem(404,"Evidence was not found");
  scope(user,file);
  if(digest(file.content)!==file.digest) throw new Problem(409,"Evidence integrity check failed");
  await audit(pool,user.id,"evidence_downloaded",id,res.locals.requestId);
  res.attachment(file.filename).type(file.media_type).send(file.content);
});
claims.post("/evidence/:id/verify",async(req,res)=>{
  const id=idOf(req);
  await mutation(req,res,"evidence_verified",async(db,user)=>{
    requireRole(user,["claims"]);
    const {rows:[file]}=await db.query("SELECT claim_id,digest,content FROM claim_evidence WHERE id=$1",[id]);
    if(!file) throw new Problem(404,"Evidence was not found");
    const claim=await lock(db,file.claim_id);scope(user,claim);
    state(claim,["UNDER_REVIEW","ASSESSMENT_PENDING","APPEAL_UNDER_REVIEW"]);
    if(digest(file.content)!==file.digest) throw new Problem(409,"Evidence integrity check failed");
    await db.query("UPDATE claim_evidence SET verified_by=$2 WHERE id=$1",[id,user.id]);
    return {id,verified:true};
  });
});
const transitions={
  assign:{roles:["claims","admin"],from:["SUBMITTED"],to:"UNDER_REVIEW"},
  request_evidence:{roles:["claims"],from:["UNDER_REVIEW","ASSESSMENT_PENDING"],to:"EVIDENCE_REQUIRED"},
  assess:{roles:["claims"],from:["UNDER_REVIEW"],to:"ASSESSMENT_PENDING"},
  approve:{roles:["claims"],from:["ASSESSMENT_PENDING"],to:"APPROVED"},
  reject:{roles:["claims"],from:["ASSESSMENT_PENDING"],to:"REJECTED"},
  appeal:{roles:["policyholder"],from:["REJECTED"],to:"APPEAL_SUBMITTED"},
  review_appeal:{roles:["claims"],from:["APPEAL_SUBMITTED"],to:"APPEAL_UNDER_REVIEW"},
  approve_appeal:{roles:["claims"],from:["APPEAL_UNDER_REVIEW"],to:"APPEAL_APPROVED"},
  reject_appeal:{roles:["claims"],from:["APPEAL_UNDER_REVIEW"],to:"APPEAL_REJECTED"},
  authorize:{roles:["finance"],from:["APPROVED","APPEAL_APPROVED"],to:"SETTLEMENT_PENDING"},
  pay:{roles:["finance"],from:["SETTLEMENT_PENDING"],to:"SETTLED"},
  close:{roles:["claims"],from:["SETTLED","APPEAL_REJECTED"],to:"CLOSED"},
} as const;
type Action=keyof typeof transitions;
const actionSchema=z.object({action:z.enum(Object.keys(transitions) as [Action,...Action[]]),reason:notes.optional(),
  officerId:uuid.optional(),payment:z.enum(["success","failure"]).default("success")});
async function apply(db:PoolClient,user:Actor,id:string,input:z.infer<typeof actionSchema>,res:Response) {
  const {action,reason}=input;
  const rule=transitions[action];
  requireRole(user,[...rule.roles]);
  const claim=await lock(db,id);
  if(user.role!=="finance") scope(user,claim,action==="assign");
  state(claim,[...rule.from]);
  if(action==="assign") {
    const officer=user.role==="claims"?user.id:input.officerId;
    if(!officer || !(await db.query("SELECT 1 FROM users WHERE id=$1 AND role='claims'",[officer])).rowCount)
      throw new Problem(422,"Select a claims officer");
    await db.query("UPDATE claims SET officer_id=$2 WHERE id=$1",[id,officer]);
  }
  if(["request_evidence","assess","approve","reject","appeal","approve_appeal","reject_appeal"].includes(action) && !reason)
    throw new Problem(422,"A written reason is required");
  if(action==="assess") await db.query("INSERT INTO claim_assessments(claim_id,actor_id,notes) VALUES($1,$2,$3)",[id,user.id,reason]);
  if(action==="appeal") await db.query("INSERT INTO claim_appeals(claim_id,reason) VALUES($1,$2)",[id,reason]);
  if(["approve","reject","approve_appeal","reject_appeal"].includes(action)) {
    const approved=action.startsWith("approve");
    if(approved && !(await db.query(`SELECT 1 FROM claim_evidence WHERE claim_id=$1 AND verified_by IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM claim_evidence WHERE claim_id=$1 AND verified_by IS NULL)`,[id])).rowCount)
      throw new Problem(422,"Verify all supporting evidence before approval");
    if(approved && Number(claim.eligible_payout)<=0) throw new Problem(422,"No payable amount remains after deductible");
    await db.query("INSERT INTO claim_decisions(claim_id,stage,actor_id,approved,reason) VALUES($1,$2,$3,$4,$5)",
      [id,action.endsWith("appeal")?"APPEAL":"INITIAL",user.id,approved,reason]);
    await db.query("UPDATE claims SET decided_at=now() WHERE id=$1",[id]);
  }
  if(action==="authorize") await db.query("INSERT INTO settlements(claim_id,amount) VALUES($1,$2)",[id,claim.eligible_payout]);
  if(action==="pay") {
    if(input.payment==="failure") {
      await db.query("INSERT INTO integration_events VALUES(gen_random_uuid()::text,'payment-sandbox',$1,now())",[{claimId:id,outcome:"failed"}]);
      return {id,status:"PAYMENT_FAILED"};
    }
    const {rows:[settlement]}=await db.query("UPDATE settlements SET paid_at=now() WHERE claim_id=$1 AND paid_at IS NULL RETURNING id,amount",[id]);
    if(!settlement) throw new Problem(409,"Settlement already paid or missing");
    await db.query("INSERT INTO payments(settlement_id,amount) VALUES($1,$2)",[settlement.id,settlement.amount]);
  }
  await db.query("UPDATE claims SET status=$2 WHERE id=$1",[id,rule.to]);
  await notify(db,claim.customer_id,"Claim update: "+rule.to.toLowerCase().replaceAll("_"," ")+".");
  return {id,status:rule.to};
}
claims.post("/claims/:id/actions",async(req,res)=>{
  const id=idOf(req);const input=actionSchema.parse(req.body);
  await mutation(req,res,"claim_"+input.action,(db,user)=>apply(db,user,id,input,res));
});
claims.get("/settlements",async(req,res)=>{
  const user=actorOf(res);requireRole(user,["finance","admin","policyholder"]);
  await page(req,res,`SELECT c.id,c.id AS claim_id,c.status,c.created_at,c.eligible_payout AS amount,s.id AS settlement_id,s.paid_at
    FROM claims c LEFT JOIN settlements s ON s.claim_id=c.id WHERE (s.id IS NOT NULL OR c.status IN ('APPROVED','APPEAL_APPROVED')) AND ($1 OR c.customer_id=$2)`,
    [user.role!=="policyholder",user.id]);
});

