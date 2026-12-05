import {createHash, randomBytes, scryptSync, timingSafeEqual} from "node:crypto";
import jwt from "jsonwebtoken";
import {Router, type Request} from "express";
import {z} from "zod";
import {pool, Problem, transaction} from "./db.js";
import type {PoolClient} from "pg";

export const roles = ["policyholder","agent","underwriter","claims","finance","admin"] as const;
export type Role = typeof roles[number];
export interface Actor { id:string; name:string; email:string; role:Role; session:string }
export const digest = (value:string|Buffer) => createHash("sha256").update(value).digest("hex");
export function hashPassword(password:string) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + scryptSync(password,salt,64).toString("hex");
}
function matches(password:string, hash:string) {
  const [salt, expected] = hash.split(":");
  return timingSafeEqual(scryptSync(password,salt,64),Buffer.from(expected,"hex"));
}
function secret() {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32) throw new Error("JWT_SECRET must contain at least 32 characters");
  return value;
}
export function requireRole(actor:Actor, allowed:Role[]) {
  if (!allowed.includes(actor.role)) throw new Problem(403,"This operation requires a different role");
}
export async function identify(req:Request):Promise<Actor> {
  let claims: jwt.JwtPayload;
  try {
    claims = jwt.verify(req.get("authorization")?.replace(/^Bearer /,"") ?? "",secret(),
      {algorithms:["HS256"],issuer:"insurecore",audience:"insurecore-portal"}) as jwt.JwtPayload;
  } catch { throw new Problem(401,"Sign in to continue"); }
  const {rows:[actor]} = await pool.query(
    "SELECT u.id,u.name,u.email,u.role,s.id AS session FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=$1 AND u.id=$2 AND s.expires_at>now()",
    [claims.sid,claims.sub]);
  if (!actor) throw new Problem(401,"Session expired");
  return actor;
}
export async function audit(db:Pick<PoolClient,"query">, actor:string|null, action:string, resource:string|null, request:string) {
  await db.query("INSERT INTO audit_logs(actor_id,action,resource_id,request_id) VALUES($1,$2,$3,$4)",[actor,action,resource,request]);
}
const credentials = z.object({email:z.string().email().max(254).transform(v=>v.toLowerCase()),password:z.string().min(12).max(128)});
const refreshSchema = z.object({refreshToken:z.string().regex(/^[a-f0-9]{64}$/)});
async function session(db:PoolClient,user:{id:string;name:string;email:string;role:Role}) {
  const refreshToken = randomBytes(32).toString("hex");
  const {rows:[row]} = await db.query(
    "INSERT INTO sessions(user_id,refresh_hash,expires_at) VALUES($1,$2,now()+interval '7 days') RETURNING id",
    [user.id,digest(refreshToken)]);
  const accessToken = jwt.sign({sid:row.id},secret(),{algorithm:"HS256",subject:user.id,issuer:"insurecore",audience:"insurecore-portal",expiresIn:"15m"});
  return {user,accessToken,refreshToken};
}
export const auth = Router();
auth.post("/register",async(req,res)=>{
  const data=credentials.extend({name:z.string().trim().min(2).max(100)}).parse(req.body);
  const result=await transaction(async db=>{
    const {rows:[user]}=await db.query(
      "INSERT INTO users(email,name,password_hash,role) VALUES($1,$2,$3,'policyholder') RETURNING id,email,name,role",
      [data.email,data.name,hashPassword(data.password)]);
    await db.query("INSERT INTO customers(id) VALUES($1)",[user.id]);
    await audit(db,user.id,"register",user.id,res.locals.requestId);
    return session(db,user);
  });
  res.status(201).json({data:result});
});
auth.post("/login",async(req,res)=>{
  const data=credentials.parse(req.body);
  const {rows:[user]}=await pool.query("SELECT id,email,name,role,password_hash FROM users WHERE email=$1",[data.email]);
  if (!matches(data.password,user?.password_hash ?? "0".repeat(32)+":"+"0".repeat(128)) || !user) {
    await audit(pool,null,"login_failed",null,res.locals.requestId);
    throw new Problem(401,"Invalid email or password");
  }
  const {password_hash: omitted,...identity}=user;
  const result=await transaction(async db=>{
    await audit(db,user.id,"login",user.id,res.locals.requestId);
    return session(db,identity as Actor);
  });
  res.json({data:result});
});
auth.post("/refresh",async(req,res)=>{
  const data=refreshSchema.parse(req.body);
  const result=await transaction(async db=>{
    const {rows:[record]}=await db.query("DELETE FROM sessions WHERE refresh_hash=$1 AND expires_at>now() RETURNING user_id",[digest(data.refreshToken)]);
    if(!record) throw new Problem(401,"Session expired");
    const {rows:[user]}=await db.query("SELECT id,email,name,role FROM users WHERE id=$1",[record.user_id]);
    return session(db,user);
  });
  res.json({data:result});
});
auth.post("/logout",async(req,res)=>{
  const actor=await identify(req);
  await pool.query("DELETE FROM sessions WHERE id=$1",[actor.session]);
  res.sendStatus(204);
});
auth.post("/forgot",async(req,res)=>{
  const email=credentials.pick({email:true}).parse(req.body).email;
  await transaction(async db=>{
    const {rows:[user]}=await db.query("SELECT id FROM users WHERE email=$1 FOR UPDATE",[email]);
    if(!user) return;
    const token=randomBytes(32).toString("hex");
    await db.query("DELETE FROM reset_tokens WHERE user_id=$1",[user.id]);
    await db.query("INSERT INTO reset_tokens VALUES($1,$2,now()+interval '20 minutes')",[digest(token),user.id]);
    // A local-only operator inbox stands in for email.
    await db.query("INSERT INTO integration_events(id,provider,payload) VALUES($1,'reset-inbox',$2)",
      [randomBytes(16).toString("hex"),{email,token}]);
  });
  res.json({data:{message:"If an account matches, a reset request was recorded in the local sandbox."}});
});
auth.post("/reset",async(req,res)=>{
  const data=credentials.pick({password:true}).extend({token:refreshSchema.shape.refreshToken}).parse(req.body);
  await transaction(async db=>{
    const {rows:[record]}=await db.query("DELETE FROM reset_tokens WHERE token_hash=$1 AND expires_at>now() RETURNING user_id",[digest(data.token)]);
    if(!record) throw new Problem(422,"Reset token is invalid or expired");
    await db.query("UPDATE users SET password_hash=$1 WHERE id=$2",[hashPassword(data.password),record.user_id]);
    await db.query("DELETE FROM sessions WHERE user_id=$1",[record.user_id]);
    await db.query("DELETE FROM integration_events WHERE provider='reset-inbox' AND payload->>'token'=$1",[data.token]);
    await audit(db,record.user_id,"password_reset",record.user_id,res.locals.requestId);
  });
  res.sendStatus(204);
});

