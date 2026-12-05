import {writeFile} from "node:fs/promises";
const ref=name=>({$ref:"#/components/schemas/"+name});
const string=(extra={})=>({type:"string",...extra});
const id=string({format:"uuid"});
const money=string({pattern:"^[0-9]{1,10}(\\.[0-9]{1,2})?$",example:"1200.50"});
const text=string({minLength:5,maxLength:2000});
const choose=(...values)=>string({enum:values});
const schema=(properties,required=Object.keys(properties))=>({type:"object",properties,required});
const email=string({format:"email"});
const password=string({minLength:12,maxLength:128});
const fields={
  Credentials:schema({email,password}),Register:schema({name:string({minLength:2}),email,password}),
  Customer:schema({name:string({minLength:2}),email,region:string(),password}),
  Forgot:schema({email}),Reset:schema({token:string(),password}),Refresh:schema({refreshToken:string()}),
  Product:schema({name:string(),description:text,base:money,limit:money,deductible:money,exclusions:{type:"array",items:string()}},["name","description","base","limit","deductible"]),
  Quote:schema({productId:id,customerId:id,risk:choose("standard","elevated")},["productId"]),
  Underwriting:schema({approved:{type:"boolean"},reason:text}),Payment:schema({payment:choose("success","failure")},[]),
  Endorsement:schema({name:string()}),Claim:schema({policyId:id,incident:string({format:"date"}),category:string(),description:text,amount:money}),
  Evidence:schema({filename:string(),mediaType:choose("application/pdf","image/png","image/jpeg"),content:string({format:"byte"})}),
  Action:schema({action:choose("assign","request_evidence","assess","approve","reject","appeal","review_appeal","approve_appeal","reject_appeal","authorize","pay","close"),reason:text,officerId:id,payment:choose("success","failure")},["action"]),
  Role:schema({role:choose("policyholder","agent","underwriter","claims","finance","admin")}),
  Identity:schema({reference:string({example:"SYN-12345"}),outcome:choose("verified","failed","pending")}),
  Incident:schema({summary:text,findings:text}),Webhook:schema({id:string(),status:choose("success","failure")}),
  Error:schema({error:schema({message:string(),requestId:string()})}),
};
const operations=[
  ...["products","quotes","policies","endorsements","claims","settlements","customers","users","notifications","integrations","jobs","audit","incidents"].map(v=>["get","/"+v,"List "+v,null,200,"list"]),
  ["get","/me","Current identity"],["get","/analytics","Claims report"],
  ["get","/claims/{id}/evidence","List claim evidence"],["get","/evidence/{id}","Download authorized evidence",null,200,"download"],
  ["post","/auth/register","Register a policyholder","Register",201,"public"],["post","/auth/login","Create session","Credentials",200,"public"],
  ["post","/auth/refresh","Rotate refresh token","Refresh",200,"public"],["post","/auth/logout","Revoke session",null,204],
  ["post","/auth/forgot","Request password reset","Forgot",200,"public"],["post","/auth/reset","Consume one-time token","Reset",204,"public"],
  ["post","/products","Publish product version","Product",201],["post","/quotes","Request a rated quote","Quote",201],
  ["post","/customers","Create a synthetic customer","Customer",201],
  ["post","/quotes/{id}/underwriting","Record underwriting decision","Underwriting"],["post","/quotes/{id}/issue","Issue policy with simulated charge","Payment"],
  ["post","/policies/{id}/renew","Renew eligible policy"],["post","/policies/{id}/endorsements","Request insured name amendment","Endorsement",201],
  ["post","/endorsements/{id}/apply","Apply endorsement"],["post","/claims","Submit eligible claim","Claim",201],
  ["post","/claims/{id}/evidence","Attach supporting evidence","Evidence",201],["post","/evidence/{id}/verify","Verify evidence integrity"],
  ["post","/claims/{id}/actions","Advance claims and settlements","Action"],["post","/users/{id}/role","Change user role and revoke sessions","Role"],
  ["post","/jobs/{id}/retry","Requeue failed notification"],["post","/integrations/identity","Simulate identity verification","Identity"],
  ["post","/incidents","Record incident report","Incident",201],["post","/webhooks/payment","Record verified sandbox event","Webhook",200,"signed"]
];
const response=(description,body)=>({description,...(body?{content:{"application/json":{schema:body}}}:{})});
const paths={};const items=[];
for(const [method,path,summary,body,status=200,mode] of operations){
  const parameters=[];
  if(path.includes("{id}"))parameters.push({in:"path",name:"id",required:true,schema:id});
  if(mode==="list")for(const name of ["page","limit","search","status","sort"])parameters.push({in:"query",name,schema:["page","limit"].includes(name)?{type:"integer",minimum:1}:string()});
  if(mode==="signed")for(const name of ["x-signature","x-timestamp"])parameters.push({in:"header",name,required:true,schema:string()});
  else if(method==="post"&&!path.startsWith("/auth")&&path!=="/customers")parameters.push({in:"header",name:"Idempotency-Key",schema:string({minLength:8,maxLength:120})});
  const envelope=schema({data:mode==="list"?{type:"array",items:{type:"object"}}:{type:"object"}});
  if(mode==="list"){envelope.properties.meta=schema({page:{type:"integer"},limit:{type:"integer"},total:{type:"integer"}});envelope.required.push("meta");}
  const success=mode==="download"?{description:"Authorized evidence attachment",content:{"application/octet-stream":{schema:string({format:"binary"})}}}:response("Success",status===204?null:envelope);
  const errors=Object.fromEntries(Object.entries({400:"Malformed request",401:"Authentication required or invalid signature",403:"Role denied",404:"Resource unavailable",409:"State conflict or duplicate",413:"Body too large",422:"Validation or eligibility failed",429:"Rate limited",503:"Dependency unavailable"}).map(([code,label])=>[code,response(label,ref("Error"))]));
  (paths[path]??={})[method]={summary,parameters,...(["public","signed"].includes(mode)?{security:[]}:{}),
    ...(body?{requestBody:{required:true,content:{"application/json":{schema:ref(body)}}}}:{}),
    responses:{[status]:success,...errors}};
  items.push({name:summary,request:{method:method.toUpperCase(),header:body?[{key:"Content-Type",value:"application/json"}]:[],
    url:"{{baseUrl}}"+path.replace("{id}","{{recordId}}"),...(body?{body:{mode:"raw",raw:JSON.stringify(Object.fromEntries(Object.entries(fields[body].properties).map(([k,v])=>[k,v.example??v.enum?.[0]??(v.type==="boolean"?true:v.type==="array"?[]:"{{"+k+"}}")]))) ,options:{raw:{language:"json"}}}}:{}),
    ...(["public","signed"].includes(mode)?{auth:{type:"noauth"}}:{})}});
}
const spec={openapi:"3.0.3",info:{title:"InsureCore API",version:"1.0.0"},servers:[{url:"/api/v1"}],security:[{bearer:[]}],
  components:{securitySchemes:{bearer:{type:"http",scheme:"bearer",bearerFormat:"JWT"}},schemas:fields},paths};
const collection={info:{name:"InsureCore Local API",schema:"https://schema.getpostman.com/json/collection/v2.1.0/collection.json"},
  auth:{type:"bearer",bearer:[{key:"token",value:"{{accessToken}}",type:"string"}]},
  variable:[{key:"baseUrl",value:"http://localhost:12412/api/v1"},{key:"accessToken",value:""},{key:"recordId",value:""}],item:items};
await writeFile(new URL("../backend/openapi.json",import.meta.url),JSON.stringify(spec,null,2)+"\n");
await writeFile(new URL("../documentation/InsureCore.postman_collection.json",import.meta.url),JSON.stringify(collection,null,2)+"\n");

