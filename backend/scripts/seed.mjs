import {randomBytes,scryptSync} from "node:crypto";
import {Client} from "pg";
const password=process.env.DEMO_PASSWORD;
if(!password||password.length<12)throw new Error("Set DEMO_PASSWORD before seeding");
const db=new Client({connectionString:process.env.DATABASE_URL});
await db.connect();
async function user(name,alias,role){
  const salt=randomBytes(16).toString("hex");
  const hash=salt+":"+scryptSync(password,salt,64).toString("hex");
  return (await db.query(`INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,$4)
    ON CONFLICT(email) DO UPDATE SET email=excluded.email RETURNING id`,[name,alias+"@insurecore.test",hash,role])).rows[0].id;
}
try{
  await db.query("BEGIN");
  await db.query("SELECT pg_advisory_xact_lock(182713)");
  const agent=await user("Maya Ellis","agent","agent");
  await user("Jamie Rowan","underwriter","underwriter");
  const claimsOfficer=await user("Robin Chen","claims","claims");
  await user("Alex Reed","finance","finance");
  await user("Avery Morgan","admin","admin");
  const names=["Home Essentials","Auto Plus","Travel Select","Business Property","Motorcycle Cover","Personal Accident","Pet Wellness","Rental Protection","Equipment Cover","Marine Cargo"];
  const versions=[];
  for(const [index,name] of names.entries()){
    const {rows:[product]}=await db.query("INSERT INTO products(name,description) VALUES($1,$2) ON CONFLICT(name) DO UPDATE SET name=excluded.name RETURNING id",[name,"Synthetic "+name.toLowerCase()+" plan for the local insurance sandbox."]);
    const {rows:[version]}=await db.query(`INSERT INTO product_versions(product_id,version,rule_version,base,coverage_limit,deductible,exclusions)
      VALUES($1,1,'2026.1',$2,$3,$4,ARRAY['intentional damage','wear and tear'])
      ON CONFLICT(product_id,version) DO UPDATE SET product_id=excluded.product_id RETURNING id`,[product.id,100+index*30,15000+index*5000,100+index*50]);
    versions.push(version.id);
  }
  for(let index=0;index<50;index++){
    const name=index===0?"Taylor Brooks":"Synthetic Customer "+String(index+1).padStart(2,"0");
    const customer=await user(name,index===0?"policyholder":"customer"+index,"policyholder");
    await db.query("INSERT INTO customers(id,agent_id,region) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",[customer,agent,["North","Central","West","South"][index%4]]);
    if(index>=20 || (await db.query("SELECT 1 FROM quotes WHERE customer_id=$1 AND breakdown ? 'seed'",[customer])).rowCount)continue;
    const status=index<12?"ISSUED":["READY","PENDING","APPROVED","REJECTED"][index%4];
    const {rows:[quote]}=await db.query(`INSERT INTO quotes(customer_id,product_version_id,created_by,premium,breakdown,risk,status)
      VALUES($1,$2,$3,250,'{"version":"2026.1","seed":true}','standard',$4) RETURNING id`,[customer,versions[index%10],agent,status]);
    if(status!=="ISSUED")continue;
    const {rows:[policy]}=await db.query("INSERT INTO policies(quote_id,customer_id) VALUES($1,$2) RETURNING id",[quote.id,customer]);
    const {rows:[term]}=await db.query("INSERT INTO policy_versions(policy_id,starts,expires,insured_name) VALUES($1,current_date-$2::int,current_date+$3::int,$4) RETURNING id",
      [policy.id,index%4===3?400:60,index%4===3?-4:300,name]);
    await db.query("INSERT INTO payments(policy_version_id,amount) VALUES($1,250)",[term.id]);
    if(index>=8)continue;
    const claimStatus=["SUBMITTED","APPROVED","REJECTED","SETTLED","APPEAL_SUBMITTED","SUBMITTED","SETTLEMENT_PENDING","EVIDENCE_REQUIRED"][index];
    const {rows:[claim]}=await db.query(`INSERT INTO claims(policy_version_id,customer_id,incident,category,description,amount,eligible_payout,status)
      VALUES($1,$2,current_date-15,'accidental damage','Synthetic example incident',1500,1400,$3) RETURNING id`,[term.id,customer,claimStatus]);
    if(claimStatus==="APPEAL_SUBMITTED") await db.query("INSERT INTO claim_appeals(claim_id,reason) VALUES($1,'Review of synthetic decision requested')",[claim.id]);
    if(["SETTLED","SETTLEMENT_PENDING"].includes(claimStatus)){
      const {rows:[settlement]}=await db.query("INSERT INTO settlements(claim_id,amount,paid_at) VALUES($1,1400,CASE WHEN $2 THEN now() END) RETURNING id",[claim.id,claimStatus==="SETTLED"]);
      if(claimStatus==="SETTLED")await db.query("INSERT INTO payments(settlement_id,amount) VALUES($1,1400)",[settlement.id]);
    }
  }
  await db.query(`UPDATE claims SET officer_id=$1 WHERE officer_id IS NULL AND description='Synthetic example incident' AND status<>'SUBMITTED'`,[claimsOfficer]);
  await db.query(`INSERT INTO claim_decisions(claim_id,stage,actor_id,approved,reason)
    SELECT id,'INITIAL',$1,status IN ('APPROVED','SETTLEMENT_PENDING','SETTLED'),'Synthetic sample decision'
    FROM claims WHERE description='Synthetic example incident' AND status IN ('APPROVED','REJECTED','APPEAL_SUBMITTED','SETTLEMENT_PENDING','SETTLED')
    ON CONFLICT DO NOTHING`,[claimsOfficer]);
  await db.query("INSERT INTO audit_logs(action,request_id) SELECT 'synthetic_seed','local-seed' WHERE NOT EXISTS(SELECT 1 FROM audit_logs WHERE action='synthetic_seed')");
  await db.query("COMMIT");
  console.log("Seeded synthetic accounts, 50 customers, 10 products and sample workflows");
}catch(error){await db.query("ROLLBACK");throw error;}finally{await db.end();}

