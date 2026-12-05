import {afterAll, beforeAll, describe, expect, test} from "vitest";
import request from "supertest";
import {randomUUID,createHmac} from "node:crypto";
import {app} from "../src/server.js";
import {pool} from "../src/db.js";

const root="/api/v1";
const client=request(app);
const password=process.env.DEMO_PASSWORD??"";
const authorization=(token:string)=>"Bearer "+token;
const create=async(name:string)=>{
  const result=await client.post(root+"/auth/register").send({name,email:randomUUID()+"@insurecore.test",password});
  expect(result.status).toBe(201);
  return result.body.data.accessToken as string;
};
const staff=async(role:string)=>{
  const result=await client.post(root+"/auth/login").send({email:role+"@insurecore.test",password});
  expect(result.status).toBe(200);
  return result.body.data.accessToken as string;
};
const get=(path:string,token:string)=>client.get(root+path).set("Authorization",authorization(token));
const post=(path:string,token:string,body:object={},key=randomUUID())=>client.post(root+path).set("Authorization",authorization(token)).set("Idempotency-Key",key).send(body);
const expectStatus=async(operation:PromiseLike<{status:number;body:any}>,code:number)=>{
  const result=await operation;
  expect(result.status,JSON.stringify(result.body)).toBe(code);
  return result.body.data;
};
let owner:string,other:string,officer:string,finance:string,admin:string,product:string;
async function issue(token:string){
  const quote=await expectStatus(post("/quotes",token,{productId:product}),201);
  return expectStatus(post("/quotes/"+quote.id+"/issue",token),200);
}
async function submit(policyId:string,category:string,key=randomUUID()){
  return post("/claims",owner,{policyId,incident:new Date().toISOString().slice(0,10),category,description:"Synthetic incident for workflow assessment",amount:"800.00"},key);
}
const action=(id:string,token:string,action:string,additional:object={},key=randomUUID())=>post("/claims/"+id+"/actions",token,{action,...additional},key);

beforeAll(async()=>{
  [owner,other,officer,finance,admin]=await Promise.all([create("Test Policyholder"),create("Other Policyholder"),staff("claims"),staff("finance"),staff("admin")]);
  product=(await expectStatus(get("/products",owner),200))[0].id;
},20000);
afterAll(()=>pool.end());

describe("InsureCore API with PostgreSQL",()=>{
  test("requires authentication and rejects cross-role administrative reads",async()=>{
    await expectStatus(client.get(root+"/products"),401);
    await expectStatus(get("/audit",owner),403);
    await expectStatus(get("/products","invalid"),401);
  });
  test("validates quotes and paginates products",async()=>{
    await expectStatus(post("/quotes",owner,{productId:"invalid"}),422);
    const response=await get("/products?limit=2&page=2",owner);
    expect(response.body.meta).toMatchObject({page:2,limit:2,total:10});
    expect(response.body.data).toHaveLength(2);
  });
  test("rotates refresh tokens and revokes old tokens",async()=>{
    const login=await expectStatus(client.post(root+"/auth/login").send({email:"policyholder@insurecore.test",password}),200);
    const body={refreshToken:login.refreshToken};
    const refresh=await expectStatus(client.post(root+"/auth/refresh").send(body),200);
    await expectStatus(client.post(root+"/auth/refresh").send(body),401);
    await expectStatus(get("/me",login.accessToken),401);
    await expectStatus(get("/me",refresh.accessToken),200);
    await expectStatus(post("/auth/logout",refresh.accessToken),204);
    await expectStatus(get("/me",refresh.accessToken),401);
  });
  test("prevents duplicate issuance while allowing retry after sandbox failure",async()=>{
    const quote=await expectStatus(post("/quotes",owner,{productId:product}),201);
    await expectStatus(post("/quotes/"+quote.id+"/issue",other),404);
    const failed=await expectStatus(post("/quotes/"+quote.id+"/issue",owner,{payment:"failure"}),200);
    expect(failed.status).toBe("PAYMENT_FAILED");
    const outcomes=await Promise.all([post("/quotes/"+quote.id+"/issue",owner),post("/quotes/"+quote.id+"/issue",owner)]);
    expect(outcomes.map(r=>r.status).sort()).toEqual([200,409]);
  });
  test("enforces date eligibility and duplicate claim constraints",async()=>{
    const policy=await issue(owner);
    await expectStatus(post("/claims",owner,{policyId:policy.id,incident:"2000-01-01",category:"water",description:"Out of period",amount:"800.00"}),422);
    const duplicate=await Promise.all([submit(policy.id,"Water damage"),submit(policy.id,"Water damage")]);
    expect(duplicate.map(r=>r.status).sort()).toEqual([201,409]);
    const key=randomUUID();
    const first=await expectStatus(submit(policy.id,"Storm damage",key),201);
    const replay=await expectStatus(submit(policy.id,"Storm damage",key),201);
    expect(replay.id).toBe(first.id);
    await expectStatus(submit(policy.id,"Window damage",key),409);
  });
  test("enforces document ownership, stops double approvals and pays once",async()=>{
    const policy=await issue(owner);
    const claim=await expectStatus(submit(policy.id,"Glass damage"),201);
    const evidence=await expectStatus(post("/claims/"+claim.id+"/evidence",owner,{
      filename:"synthetic.pdf",mediaType:"application/pdf",content:Buffer.from("%PDF-1.4\n%%EOF").toString("base64")
    }),201);
    await expectStatus(get("/evidence/"+evidence.id,other),404);
    await expectStatus(get("/evidence/"+evidence.id,officer),404);
    await expectStatus(get("/evidence/"+evidence.id,owner),200);
    await expectStatus(get("/evidence/"+evidence.id,admin),200);
    await expectStatus(action(claim.id,officer,"assign"),200);
    await expectStatus(action(claim.id,officer,"assess",{reason:"Synthetic assessment complete"}),200);
    await expectStatus(action(claim.id,officer,"approve",{reason:"Policy covers incident"}),422);
    await expectStatus(post("/evidence/"+evidence.id+"/verify",officer),200);
    const approvals=await Promise.all([action(claim.id,officer,"approve",{reason:"Policy covers incident"}),action(claim.id,officer,"approve",{reason:"Policy covers incident"})]);
    expect(approvals.map(r=>r.status).sort()).toEqual([200,409]);
    await expectStatus(action(claim.id,finance,"authorize"),200);
    const failed=await expectStatus(action(claim.id,finance,"pay",{payment:"failure"}),200);
    expect(failed.status).toBe("PAYMENT_FAILED");
    const key=randomUUID();
    const payouts=await Promise.all([action(claim.id,finance,"pay",{},key),action(claim.id,finance,"pay",{},key)]);
    expect(payouts.map(r=>r.status)).toEqual([200,200]);
    const result=await pool.query("SELECT count(*)::int AS total FROM payments p JOIN settlements s ON s.id=p.settlement_id WHERE s.claim_id=$1",[claim.id]);
    expect(result.rows[0].total).toBe(1);
    await expectStatus(action(claim.id,finance,"pay"),409);
  },15000);
  test("rejects unsigned webhooks and deduplicates signed events",async()=>{
    const payload=JSON.stringify({id:randomUUID(),status:"success"});
    const now=Math.floor(Date.now()/1000).toString();
    const signature=createHmac("sha256",process.env.WEBHOOK_SECRET??"").update(now+"."+payload).digest("hex");
    await expectStatus(client.post(root+"/webhooks/payment").type("json").send(payload),401);
    const send=()=>client.post(root+"/webhooks/payment").type("json").set("x-timestamp",now).set("x-signature",signature).send(payload);
    expect((await expectStatus(send(),200)).recorded).toBe(true);
    expect((await expectStatus(send(),200)).recorded).toBe(false);
  });
  test("database prevents audit history changes",async()=>{
    await expect(pool.query("UPDATE audit_logs SET action='changed' WHERE request_id='local-seed'")).rejects.toThrow(/append-only/);
  });
  test("supports underwriting to policy issuance across roles",async()=>{
    const underwriter=await staff("underwriter");
    const quote=await expectStatus(post("/quotes",owner,{productId:product,risk:"elevated"}),201);
    expect(quote.status).toBe("PENDING");
    await expectStatus(post("/quotes/"+quote.id+"/issue",owner),409);
    await expectStatus(post("/quotes/"+quote.id+"/underwriting",underwriter,{approved:true,reason:"Synthetic risk reviewed"}),200);
    await expectStatus(post("/quotes/"+quote.id+"/issue",owner),200);
  });
  test("records rejection and a separate appeal decision",async()=>{
    const policy=await issue(owner);
    const claim=await expectStatus(submit(policy.id,"Appeal scenario"),201);
    await expectStatus(action(claim.id,officer,"assign"),200);
    await expectStatus(action(claim.id,officer,"assess",{reason:"Synthetic assessment complete"}),200);
    await expectStatus(action(claim.id,officer,"reject",{reason:"Inadequate supporting evidence"}),200);
    await expectStatus(action(claim.id,owner,"appeal",{reason:"Request independent reconsideration"}),200);
    await expectStatus(action(claim.id,officer,"review_appeal"),200);
    await expectStatus(action(claim.id,officer,"reject_appeal",{reason:"Evidence remains incomplete"}),200);
    await expectStatus(action(claim.id,finance,"authorize"),409);
  });
  test("lets assigned agents rate quotes without giving unrelated users access",async()=>{
    const agent=await staff("agent");
    const email=randomUUID()+"@insurecore.test";
    const customer=await expectStatus(post("/customers",agent,{name:"Assigned Customer",region:"North",email,password}),201);
    const quote=await expectStatus(post("/quotes",agent,{productId:product,customerId:customer.id}),201);
    await expectStatus(post("/quotes/"+quote.id+"/issue",agent),200);
    const unrelated=(await expectStatus(get("/quotes",other),200)).some((row:{id:string})=>row.id===quote.id);
    expect(unrelated).toBe(false);
  });
  test("changes a user's role and revokes their previous session",async()=>{
    const token=await create("Role Test Customer");
    const user=await expectStatus(get("/me",token),200);
    await expectStatus(post("/users/"+user.id+"/role",token,{role:"admin"}),403);
    await expectStatus(post("/users/"+user.id+"/role",admin,{role:"agent"}),200);
    await expectStatus(get("/me",token),401);
  });
  test("applies endorsements and guards out-of-window renewals",async()=>{
    const policy=await issue(owner);
    const endorsement=await expectStatus(post("/policies/"+policy.id+"/endorsements",owner,{name:"Updated Insured"}),201);
    await expectStatus(post("/endorsements/"+endorsement.id+"/apply",other),403);
    await expectStatus(post("/endorsements/"+endorsement.id+"/apply",admin),200);
    await expectStatus(post("/endorsements/"+endorsement.id+"/apply",admin),409);
    await expectStatus(post("/policies/"+policy.id+"/renew",owner),409);
    await pool.query("UPDATE policy_versions SET expires=current_date+5 WHERE policy_id=$1",[policy.id]);
    await expectStatus(post("/policies/"+policy.id+"/renew",owner),200);
    await expectStatus(post("/policies/"+policy.id+"/renew",owner),409);
  });
});

