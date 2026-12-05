"use client";
import {useEffect,useState,type FormEvent} from "react";
import {QueryClient,QueryClientProvider,useQuery,useQueryClient} from "@tanstack/react-query";
import {ArrowDownToLine,ArrowRight,Bell,BriefcaseBusiness,ChartNoAxesCombined,ChevronLeft,ChevronRight,ClipboardCheck,FileCheck2,FileText,House,Layers3,LogOut,Menu,Search,Settings,ShieldCheck,Users,WalletCards} from "lucide-react";
import {Bar,BarChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from "recharts";
import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {z} from "zod";

type RecordRow=Record<string,unknown>&{id:string};
type Session={user:{id:string;name:string;role:string};accessToken:string;refreshToken:string};
type Field={key:string;label:string;type?:string;options?:string[];default?:string};
type Task={label:string;path:string;fields?:Field[];fixed?:Record<string,unknown>;file?:boolean};
const api=process.env.NEXT_PUBLIC_API_URL??"http://localhost:12412/api/v1";
const items={
  products:["Products",Layers3],quotes:["Quotes",FileText],policies:["Policies",ShieldCheck],claims:["Claims",ClipboardCheck],
  endorsements:["Endorsements",FileCheck2],customers:["Customers",Users],settlements:["Settlements",WalletCards],
  users:["Users",Users],audit:["Audit trail",FileText],jobs:["Background jobs",Settings],integrations:["Integrations",Layers3],
  incidents:["Incidents",BriefcaseBusiness],analytics:["Reports",ChartNoAxesCombined],notifications:["Notifications",Bell],
} as const;
type Section=keyof typeof items;
const navigation:Record<string,Section[]>={
  policyholder:["products","quotes","policies","endorsements","claims","settlements","notifications"],
  agent:["customers","products","quotes","policies","endorsements","notifications"],
  underwriter:["quotes","notifications"],claims:["claims","notifications"],
  finance:["settlements","analytics","notifications"],
  admin:["users","customers","products","quotes","policies","endorsements","claims","settlements","analytics","audit","integrations","jobs","incidents","notifications"],
};
const roleNames:Record<string,string>={policyholder:"Policyholder",agent:"Insurance Agent",underwriter:"Underwriter",claims:"Claims Officer",finance:"Finance Officer",admin:"Administrator"};
const field=(key:string,label:string,type?:string):Field=>({key,label,type});
const options=(key:string,label:string,values:string[]):Field=>({key,label,options:values});
const reason=field("reason","Reason","textarea");
const payment=options("payment","Simulated payment",["success","failure"]);
const readable=(value:string)=>value.toLowerCase().replaceAll("_"," ").replace(/^./,v=>v.toUpperCase());
const price=(value:unknown)=>Number(value).toLocaleString("en-US",{style:"currency",currency:"USD"});
function valueText(value:unknown,key="") {
  if(value==null)return "—";
  if(["premium","deductible","coverage_limit","amount","base","eligible_payout"].includes(key))return price(value);
  if(Array.isArray(value))return value.join(", ");
  if(typeof value==="object")return JSON.stringify(value,null,2);
  return String(value);
}
const columns:Record<string,string[]>={
  products:["name","coverage_limit","deductible","base","version"],quotes:["product","customer","premium","risk","status"],
  policies:["product","insured_name","starts","expires","status"],claims:["product","category","incident","amount","status"],
  settlements:["claim_id","amount","paid_at","status"],customers:["name","email","region"],users:["name","email","role"],
  endorsements:["policy_id","requested_name","status"],audit:["action","resource_id","request_id","created_at"],
  jobs:["id","attempts","available_at","status"],integrations:["id","provider","created_at"],incidents:["summary","findings","created_at"],
  notifications:["message","delivered_at","created_at"],
};

async function raw(path:string,token?:string,init:RequestInit={}){
  const base=window.location.protocol==="https:"?"/api/v1":api;
  const response=await fetch(base+path,{...init,headers:{...(init.body?{"Content-Type":"application/json"}:{}),
    ...(token?{Authorization:"Bearer "+token}:{}),...init.headers}});
  if(!response.ok){const error=await response.json().catch(()=>null);throw Object.assign(new Error(error?.error?.message??"Service unavailable"),{status:response.status});}
  return response;
}
function initialTasks(section:Section,role:string):Task[]{
  if(section==="customers"&&["agent","admin"].includes(role))return [{label:"Create customer",path:"/customers",fields:[
    field("name","Full name"),field("email","Email address","email"),field("region","Region"),field("password","Temporary password","password")]}];
  if(section==="quotes"&&["policyholder","agent"].includes(role))return [{label:"Request quote",path:"/quotes",fields:[
    field("productId","Product ID"),...(role==="agent"?[field("customerId","Customer ID")]:[]),options("risk","Risk class",["standard","elevated"])]}];
  if(section==="claims"&&role==="policyholder")return [{label:"Submit claim",path:"/claims",fields:[field("policyId","Policy ID"),field("incident","Incident date","date"),field("category","Category"),field("description","Incident details","textarea"),field("amount","Claim amount")]}];
  if(section==="products"&&role==="admin")return [{label:"Publish product version",path:"/products",fields:[field("name","Product name"),field("description","Description","textarea"),field("base","Base premium"),field("limit","Coverage limit"),field("deductible","Deductible"),field("exclusions","Exclusions separated by commas","optional")]}];
  if(section==="incidents"&&role==="admin")return [{label:"Record incident",path:"/incidents",fields:[field("summary","Summary"),field("findings","Findings","textarea")]}];
  if(section==="integrations"&&role==="admin")return [{label:"Simulate identity check",path:"/integrations/identity",fields:[field("reference","Synthetic reference (SYN-...)"),options("outcome","Outcome",["verified","failed","pending"])]}];
  return [];
}
function actions(section:Section,row:RecordRow,role:string):Task[]{
  const state=row.status;
  const path="/"+section+"/"+row.id;
  const claim=(label:string,action:string,fields?:Field[]):Task=>({label,path:"/claims/"+row.id+"/actions",fixed:{action},fields});
  if(section==="products"&&role==="policyholder")return [{label:"Request quote",path:"/quotes",fixed:{productId:row.id},fields:[options("risk","Risk class",["standard","elevated"])]}];
  if(section==="quotes"){
    if(role==="underwriter"&&state==="PENDING")return [true,false].map(approved=>({label:approved?"Approve underwriting":"Reject underwriting",path:path+"/underwriting",fixed:{approved},fields:[reason]}));
    if(["agent","policyholder"].includes(role)&&["READY","APPROVED"].includes(String(state)))return [{label:"Issue policy",path:path+"/issue",fields:[payment]}];
  }
  if(section==="policies"&&["agent","policyholder"].includes(role))return [{label:"Renew policy",path:path+"/renew"},
    ...(state==="ACTIVE"?[{label:"Request endorsement",path:path+"/endorsements",fields:[field("name","Updated insured name")]}]:[])];
  if(section==="endorsements"&&state==="REQUESTED"&&["agent","admin"].includes(role))return [{label:"Apply endorsement",path:path+"/apply"}];
  if(section==="claims"&&role==="policyholder")return [
    ...(["SUBMITTED","UNDER_REVIEW","EVIDENCE_REQUIRED","APPEAL_SUBMITTED"].includes(String(state))?[{label:"Upload evidence",path:path+"/evidence",file:true}]:[]),
    ...(state==="REJECTED"?[claim("Submit appeal","appeal",[reason])]:[])];
  if(section==="claims"&&role==="admin"&&state==="SUBMITTED")return [claim("Assign officer","assign",[field("officerId","Claims officer ID")])];
  if(section==="claims"&&role==="claims"){
    if(state==="SUBMITTED")return [claim("Assign to me","assign")];
    if(state==="UNDER_REVIEW")return [claim("Record assessment","assess",[reason]),claim("Request more evidence","request_evidence",[reason])];
    if(state==="ASSESSMENT_PENDING")return [claim("Approve claim","approve",[reason]),claim("Reject claim","reject",[reason]),claim("Request more evidence","request_evidence",[reason])];
    if(state==="APPEAL_SUBMITTED")return [claim("Review appeal","review_appeal")];
    if(state==="APPEAL_UNDER_REVIEW")return [claim("Approve appeal","approve_appeal",[reason]),claim("Reject appeal","reject_appeal",[reason])];
    if(state==="SETTLED"||state==="APPEAL_REJECTED")return [claim("Close claim","close")];
  }
  if(section==="settlements"&&role==="finance"){
    if(state==="APPROVED"||state==="APPEAL_APPROVED")return [claim("Authorize settlement","authorize")];
    if(state==="SETTLEMENT_PENDING")return [claim("Process payout","pay",[payment])];
  }
  if(section==="users"&&role==="admin")return [{label:"Change role",path:path+"/role",fields:[options("role","Role",Object.keys(roleNames))]}];
  if(section==="jobs"&&role==="admin"&&state==="FAILED")return [{label:"Retry job",path:path+"/retry"}];
  return [];
}

const loginSchema=z.object({email:z.string().email(),password:z.string().min(12,"Enter at least 12 characters"),name:z.string(),token:z.string()});
function Access({onSession}:{onSession:(s:Session)=>void}){
  const [mode,setMode]=useState("login");const [message,setMessage]=useState("");const [busy,setBusy]=useState(false);
  const form=useForm<z.infer<typeof loginSchema>>({resolver:mode==="login"||mode==="register"?zodResolver(loginSchema):undefined,defaultValues:{email:"",password:"",name:"",token:""}});
  const labels:Record<string,string>={login:"Sign in",register:"Create account",forgot:"Request reset",reset:"Reset password"};
  const submit=form.handleSubmit(async input=>{
    setBusy(true);setMessage("");
    try{
      const body=mode==="login"?{email:input.email,password:input.password}:mode==="register"?{email:input.email,password:input.password,name:input.name}:mode==="forgot"?{email:input.email}:{password:input.password,token:input.token};
      const response=await raw("/auth/"+mode,undefined,{method:"POST",body:JSON.stringify(body)});
      if(mode==="login"||mode==="register")onSession((await response.json()).data);
      else setMessage(mode==="forgot"?"If an account matches, a reset request was recorded in the local sandbox.":"Password reset. You can now sign in.");
    }catch(error){setMessage((error as Error).message);}finally{setBusy(false);}
  });
  return <main className="access"><section className="access-brand">
    <div className="brand"><span><ShieldCheck size={22}/></span>InsureCore</div>
    <div className="access-copy"><h1>Insurance operations, in one place.</h1><p>Manage coverage, review applications, and follow claims from submission to settlement.</p></div>
    <div className="access-footer">Local insurance workspace</div>
  </section><section className="access-form"><form onSubmit={submit}>
    <h2>{labels[mode]}</h2>
    {mode==="register"&&<label>Full name<input required minLength={2} autoComplete="name" {...form.register("name")}/></label>}
    {mode!=="reset"&&<label>Email address<input type="email" autoComplete="email" required {...form.register("email")}/><small>{form.formState.errors.email?.message}</small></label>}
    {mode==="reset"&&<label>Reset token<input required {...form.register("token")}/></label>}
    {mode!=="forgot"&&<label>Password<input type="password" required autoComplete={mode==="login"?"current-password":"new-password"} {...form.register("password")}/><small>{form.formState.errors.password?.message}</small></label>}
    {message&&<p role="status" className="notice">{message}</p>}
    <button className="primary full" disabled={busy}>{busy?"Please wait…":labels[mode]}<ArrowRight size={17}/></button>
    <div className="access-links">{["login","register","forgot","reset"].filter(v=>v!==mode).map(v=><button type="button" key={v} onClick={()=>{setMode(v);setMessage("");form.reset();}}>{labels[v]}</button>)}</div>
  </form></section></main>;
}

function Dashboard({session,changeSession}:{session:Session;changeSession:(s:Session|null)=>void}){
  const [section,setSection]=useState<Section|"home"|"profile">("home");
  const [search,setSearch]=useState("");const [status,setStatus]=useState("");const [page,setPage]=useState(1);
  const [selected,setSelected]=useState<RecordRow|null>(null);const [task,setTask]=useState<Task|null>(null);
  const [comparison,setComparison]=useState<RecordRow[]>([]);
  const [message,setMessage]=useState("");const [failure,setFailure]=useState("");const [busy,setBusy]=useState(false);const [menu,setMenu]=useState(false);
  const cache=useQueryClient();const role=session.user.role;const sections=navigation[role]??[];
  const table=section!=="home"&&section!=="profile"&&section!=="analytics"?section:null;
  const token=session.accessToken;
  async function get(path:string){return (await raw(path,token)).json();}
  const overview=useQuery({queryKey:["overview",token],queryFn:()=>Promise.all(sections.filter(s=>s!=="analytics").slice(0,5).map(async s=>({section:s,total:(await get("/"+s+"?limit=1")).meta.total}))),enabled:section==="home",retry:false});
  const listing=useQuery({queryKey:["listing",token,table,page,search,status],queryFn:()=>get("/"+table+"?"+new URLSearchParams({page:String(page),search,status})),enabled:!!table,retry:false});
  const report=useQuery({queryKey:["analytics",token],queryFn:()=>get("/analytics"),enabled:section==="analytics",retry:false});
  const selectors:{key:string;path:string;label:string}[]=[
    {key:"productId",path:"products",label:"name"},{key:"customerId",path:"customers",label:"name"},
    {key:"policyId",path:"policies",label:"product"},{key:"officerId",path:"users",label:"name"},
  ];
  const selector=selectors.filter(option=>task?.fields?.some(f=>f.key===option.key));
  const firstChoice=useQuery({queryKey:["choices",token,selector[0]?.path],queryFn:()=>get("/"+selector[0].path+"?limit=100"),enabled:!!selector[0],retry:false});
  const secondChoice=useQuery({queryKey:["choices",token,selector[1]?.path],queryFn:()=>get("/"+selector[1].path+"?limit=100"),enabled:!!selector[1],retry:false});
  const docs=useQuery({queryKey:["evidence",token,selected?.id],queryFn:()=>get("/claims/"+selected?.id+"/evidence"),enabled:section==="claims"&&!!selected&&!(role==="claims"&&!selected.officer_id),retry:false});
  function navigate(value:typeof section){setSection(value);setSearch("");setStatus("");setPage(1);setSelected(null);setTask(null);setMenu(false);setMessage("");}
  function begin(next:Task){setTask(next);setFailure("");setMessage("");}
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!task)return;
    setBusy(true);setFailure("");
    try{
      const form=new FormData(event.currentTarget);
      const payload:Record<string,unknown>={...task.fixed};
      for(const [key,value] of form){
        if(typeof value==="string")payload[key]=key==="exclusions"?value.split(",").map(v=>v.trim()).filter(Boolean):value;
        else if(key==="file"){
          if(value.size>5242880)throw new Error("Maximum file size is 5 MB.");
          const content=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.onerror=reject;reader.readAsDataURL(value);});
          Object.assign(payload,{filename:value.name,mediaType:value.type,content});
        }
      }
      const response=await raw(task.path,token,{method:"POST",body:JSON.stringify(payload),headers:{"Idempotency-Key":crypto.randomUUID()}});
      const body=await response.json();
      setMessage(body.data?.status==="PAYMENT_FAILED"?"Sandbox payment failed. You can retry the operation.":task.label+" completed.");
      setTask(null);setSelected(null);await cache.invalidateQueries();
    }catch(error){setFailure((error as Error).message);}finally{setBusy(false);}
  }
  async function refresh(){try{changeSession((await (await raw("/auth/refresh",undefined,{method:"POST",body:JSON.stringify({refreshToken:session.refreshToken})})).json()).data);}catch{changeSession(null);}}
  async function download(file:RecordRow){
    try{
      const blob=await (await raw("/evidence/"+file.id,token)).blob();
      const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=String(file.filename);link.click();URL.revokeObjectURL(url);
    }catch(error){setMessage((error as Error).message);}
  }
  const title=section==="home"?"Overview":section==="profile"?"My profile":items[section][0];
  const error=overview.error??listing.error??report.error;
  return <div className="shell">
    <aside className={menu?"sidebar open":"sidebar"}><div className="brand"><span><ShieldCheck size={22}/></span>InsureCore</div>
      <div className="nav-caption">Workspace</div><nav aria-label="Workspace navigation"><button className={section==="home"?"active":""} onClick={()=>navigate("home")}><House size={18}/>Overview</button>
      {sections.map(s=>{const [label,Icon]=items[s];return <button key={s} className={section===s?"active":""} onClick={()=>navigate(s)}><Icon size={18}/>{label}</button>;})}</nav>
      <div className="sidebar-foot"><button onClick={()=>navigate("profile")}><span className="avatar">{session.user.name.slice(0,2).toUpperCase()}</span><span>{session.user.name}<small>{roleNames[role]}</small></span></button></div>
    </aside>
    <div className="workspace"><header className="top"><button className="mobile icon" aria-label="Toggle navigation" onClick={()=>setMenu(!menu)}><Menu size={21}/></button><span>{roleNames[role]} workspace</span><div>
      <button className="icon" aria-label="Notifications" onClick={()=>navigate("notifications")}><Bell size={19}/></button>
      <button className="icon" aria-label="Sign out" onClick={async()=>{try{await raw("/auth/logout",token,{method:"POST"});}finally{changeSession(null);}}}><LogOut size={19}/></button>
    </div></header><main className="content">
      <div className="heading"><div><h1>{title}</h1>{section==="home"&&<p>Welcome back, {session.user.name}.</p>}</div>
      {table&&initialTasks(table,role).map(t=><button className="primary" key={t.label} onClick={()=>begin(t)}>{t.label}<ArrowRight size={17}/></button>)}</div>
      {message&&<p className="notice" role="status">{message}</p>}
      {error&&<p className="notice error" role="alert">{error.message} <button onClick={refresh}>Refresh session</button></p>}
      {section==="profile"&&<section className="panel detail"><h2>Account details</h2><p>{session.user.name}</p><p>{roleNames[role]}</p><p className="mono">{session.user.id}</p><button className="secondary" onClick={refresh}>Refresh session</button></section>}
      {section==="home"&&<>{overview.isLoading&&<p role="status">Loading workspace…</p>}<div className="cards">{overview.data?.map(({section:s,total})=>{const [label,Icon]=items[s];return <button key={s} className="metric" onClick={()=>navigate(s)}><span className="metric-icon"><Icon size={20}/></span><span>{label}</span><strong>{total}</strong><ArrowRight className="metric-arrow" size={16}/></button>;})}</div>
      <section className="panel quick"><h2>Workspace shortcuts</h2><div>{sections.slice(0,8).map(s=><button className="secondary" key={s} onClick={()=>navigate(s)}>{items[s][0]}<ArrowRight size={15}/></button>)}</div></section></>}
      {section==="analytics"&&<>{report.isLoading&&<p role="status">Loading report…</p>}{report.data&&<section className="panel detail"><h2>Claims by status</h2>
        <p>{report.data.data.total} claims · {report.data.data.backlog} in backlog · {price(report.data.data.settled)} settled</p>
        <div className="chart"><ResponsiveContainer><BarChart data={Object.entries(report.data.data.status).map(([status,total])=>({status:readable(status),total}))}><XAxis dataKey="status"/><YAxis allowDecimals={false}/><Tooltip/><Bar dataKey="total" fill="#31685b" radius={[4,4,0,0]}/></BarChart></ResponsiveContainer></div>
        <p>Average processing hours: {report.data.data.averageHours??"—"} · Median: {report.data.data.medianHours??"—"}</p>
        <p>High-value claims: {report.data.data.highValue.length} · Possible duplicates: {report.data.data.possibleDuplicates.length}</p>
        <button className="secondary" onClick={()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(report.data.data,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="insurecore-claims-report.json";a.click();URL.revokeObjectURL(url);}}><ArrowDownToLine size={16}/>Export report</button>
      </section>}</>}
      {table&&<section className="panel"><div className="filters"><label className="search"><Search size={17}/><input aria-label="Search records" placeholder="Search records" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label>
        {columns[table].includes("status")&&<input className="status-filter" aria-label="Status filter" placeholder="Filter by status" value={status} onChange={e=>{setStatus(e.target.value.toUpperCase().replaceAll(" ","_"));setPage(1);}}/>}</div>
        <div className="table-wrap"><table><thead><tr>{columns[table].map(k=><th key={k}>{readable(k)}</th>)}<th><span className="sr-only">Details</span></th></tr></thead><tbody>
        {listing.data?.data.map((row:RecordRow)=><tr key={row.id}>{columns[table].map(k=><td key={k}>{k==="status"?<span className={"badge "+(String(row[k]).includes("REJECTED")?"bad":"")}>{readable(String(row[k]))}</span>:valueText(row[k],k)}</td>)}<td><button className="text-button" onClick={()=>{setSelected(row);setTask(null);}}>View <ChevronRight size={15}/></button>
        {table==="products"&&<button className="text-button" aria-pressed={comparison.some(item=>item.id===row.id)} onClick={()=>setComparison(items=>items.some(item=>item.id===row.id)?items.filter(item=>item.id!==row.id):[...items.slice(-2),row])}>Compare</button>}</td></tr>)}</tbody></table></div>
        {listing.isLoading&&<p className="empty" role="status">Loading records…</p>}{listing.data?.data.length===0&&<p className="empty">No records found.</p>}
        <div className="pagination"><span>Page {page}</span><button className="icon" aria-label="Previous page" disabled={page===1} onClick={()=>setPage(page-1)}><ChevronLeft size={18}/></button><button className="icon" aria-label="Next page" disabled={page*20>=(listing.data?.meta.total??0)} onClick={()=>setPage(page+1)}><ChevronRight size={18}/></button></div>
      </section>}
      {table==="products"&&comparison.length>0&&<section className="panel detail"><div className="heading"><h2>Compare coverage</h2><button className="secondary" onClick={()=>setComparison([])}>Clear comparison</button></div><div className="table-wrap"><table><thead><tr><th>Coverage terms</th>{comparison.map(row=><th key={row.id}>{String(row.name)}</th>)}</tr></thead><tbody>{["coverage_limit","deductible","base","exclusions"].map(key=><tr key={key}><th scope="row">{readable(key)}</th>{comparison.map(row=><td key={row.id}>{valueText(row[key],key)||"None listed"}</td>)}</tr>)}</tbody></table></div></section>}
      {selected&&table&&<section className="panel detail"><div className="heading"><h2>Record details</h2><button className="secondary" onClick={()=>setSelected(null)}>Close details</button></div>
        <dl>{Object.entries(selected).map(([key,value])=><div key={key}><dt>{readable(key)}</dt><dd>{valueText(value,key)}</dd></div>)}</dl>
        <div className="actions">{actions(table,selected,role).map(t=><button className="primary" key={t.label} onClick={()=>begin(t)}>{t.label}</button>)}</div>
        {table==="claims"&&docs.data&&<div className="evidence"><h3>Supporting evidence</h3>{!docs.data.data.length&&<p>No supporting files yet.</p>}{docs.data.data.map((file:RecordRow)=><div key={file.id}><button className="secondary" onClick={()=>download(file)}><ArrowDownToLine size={15}/>{String(file.filename)}</button>
        {role==="claims"&&!file.verified_by&&["UNDER_REVIEW","ASSESSMENT_PENDING","APPEAL_UNDER_REVIEW"].includes(String(selected.status))&&<button className="secondary" onClick={()=>begin({label:"Verify evidence",path:"/evidence/"+file.id+"/verify"})}>Verify</button>}</div>)}</div>}
      </section>}
      {task&&<dialog className="dialog" ref={node=>{if(node&&!node.open)node.showModal();}} onCancel={()=>setTask(null)} aria-labelledby="task-title"><form onSubmit={submit}>
        <h2 id="task-title">{task.label}</h2>{task.fields?.map(f=>{
          const index=selector.findIndex(item=>item.key===f.key), choice=index===0?firstChoice:index===1?secondChoice:null;
          const choices=(choice?.data?.data??[]) as RecordRow[];
          return <label key={f.key}>{f.label}{choice&&!choice.isError?<select name={f.key} required defaultValue=""><option value="">{choice.isLoading?"Loading records…":"Select a record"}</option>{choices.filter(row=>f.key!=="officerId"||row.role==="claims").map(row=><option key={row.id} value={row.id}>{String(row[selector[index].label])} · {row.id.slice(0,8)}</option>)}</select>:f.options?<select name={f.key}>{f.options.map(v=><option key={v} value={v}>{readable(v)}</option>)}</select>:f.type==="textarea"?<textarea required name={f.key} maxLength={2000}/>:<input required={f.type!=="optional"} name={f.key} defaultValue={f.default} type={f.type==="optional"?"text":f.type??"text"} minLength={f.type==="password"?12:undefined}/>}</label>;
        })}
        {task.file&&<label>Supporting file<input type="file" name="file" required accept="application/pdf,image/png,image/jpeg"/><small>PDF, PNG or JPEG, up to 5 MB.</small></label>}
        {failure&&<p className="notice error" role="alert">{failure}</p>}<div className="actions"><button className="secondary" type="button" onClick={()=>setTask(null)}>Cancel</button><button className="primary" disabled={busy}>{busy?"Saving…":"Confirm"}</button></div>
      </form></dialog>}
    </main></div>
  </div>;
}

export default function Page(){
  const [client]=useState(()=>new QueryClient());const [session,setSession]=useState<Session|null>(null);
  useEffect(()=>{try{setSession(JSON.parse(sessionStorage.getItem("insurecore-session")??"null"));}catch{sessionStorage.removeItem("insurecore-session");}},[]);
  function change(next:Session|null){if(next)sessionStorage.setItem("insurecore-session",JSON.stringify(next));else{sessionStorage.removeItem("insurecore-session");client.clear();}setSession(next);}
  return <QueryClientProvider client={client}>{session?<Dashboard session={session} changeSession={change}/>:<Access onSession={change}/>}</QueryClientProvider>;
}

