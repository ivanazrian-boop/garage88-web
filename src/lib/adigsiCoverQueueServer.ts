import {env} from "cloudflare:workers";
import {createClient} from "@supabase/supabase-js";
import {generateAdigsiAi} from "./adigsiBriaServer";
import {generateCovers,getGarage88Logo} from "./adigsiCoverRenderServer";

const TABLE="adigsi_cover_queue";
const bindings=env as unknown as Record<string,unknown>;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATES=["PENDING","RUNNING","COMPLETED","FAILED","SKIPPED","CANCELLED"] as const;
type Job={id:string;car_id:string;status:string;stage:string;force:boolean;hero_title:string|null;font_mode:"black"|"white";source_url:string|null;claim_token:string;started_at:string|null};
export class QueueError extends Error {constructor(public status:number,message:string){super(message)}}
export const queueJson=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
export function queueError(e:unknown){if(e instanceof QueueError)return queueJson({ok:false,error:e.message},e.status);console.error("ADIGSI queue",e);return queueJson({ok:false,error:"Queue failed; inspect server logs."},500);}
export function queueAuth(request:Request){
  const token=bindings.ADIGSI_COVER_TOKEN;
  if(typeof token!=="string"||token.length<32)throw new QueueError(503,"ADIGSI_COVER_TOKEN not configured.");
  if(request.headers.get("Authorization")!==`Bearer ${token}`)throw new QueueError(401,"Unauthorized.");
  const origin=request.headers.get("origin");
  const allowed=[new URL(request.url).origin,"https://chatgpt.com",...String(bindings.ADIGSI_COVER_ALLOWED_ORIGINS??"").split(",").map(x=>x.trim()).filter(Boolean)];
  if(origin&&!allowed.includes(origin))throw new QueueError(403,"Origin not allowed.");
}
function db(){
  if(typeof bindings.SUPABASE_URL!=="string"||typeof bindings.SUPABASE_SERVICE_KEY!=="string")throw new QueueError(503,"Database not configured.");
  return createClient(bindings.SUPABASE_URL,bindings.SUPABASE_SERVICE_KEY,{auth:{persistSession:false}});
}
function check(error:{message:string}|null){if(error)throw new Error(error.message);}
function isId(id:unknown):id is string{return typeof id==="string"&&UUID.test(id);}
function confirm(args:Record<string,unknown>){if(args.confirm!==true)throw new QueueError(400,"Explicit confirmation is required.");}
export async function queueBody(request:Request):Promise<Record<string,unknown>>{
  if(!request.headers.get("content-type")?.includes("application/json"))throw new QueueError(415,"JSON required.");
  const raw=await request.text();
  if(raw.length>100_000)throw new QueueError(413,"Request too large.");
  let value:unknown;try{value=JSON.parse(raw)}catch{throw new QueueError(400,"Invalid JSON.");}
  if(!value||typeof value!=="object"||Array.isArray(value))throw new QueueError(400,"Expected JSON object.");
  return value as Record<string,unknown>;
}
const carCols="id,brand,model,variant,year,branch,status,ig_image_url,meta_image_url,cover_source_image_url,created_at";
const hasBoth=(c:{ig_image_url?:string|null;meta_image_url?:string|null})=>Boolean(c.ig_image_url?.trim()&&c.meta_image_url?.trim());
export async function previewCovers(args:Record<string,unknown>){
  const limit=args.limit??20;
  if(!Number.isInteger(limit)||Number(limit)<1||Number(limit)>200)throw new QueueError(400,"limit must be 1–200.");
  const branch=typeof args.branch==="string"?args.branch.trim().toLowerCase():"";
  const client=db();
  const rows:any[]=[];
  for(let offset=0;offset<10000;offset+=500){
    const {data,error}=await client.from("cars").select(carCols).eq("status","READY").order("created_at",{ascending:false}).order("id",{ascending:true}).range(offset,offset+499);
    check(error);if(!data?.length)break;
    rows.push(...data);if(data.length<500)break;
  }
  const {data:active,error}=await client.from(TABLE).select("car_id").in("status",["PENDING","RUNNING"]);check(error);
  const activeIds=new Set((active??[]).map(x=>x.car_id));
  const eligible=rows.filter(c=>!hasBoth(c)&&!activeIds.has(c.id)&&(!branch||String(c.branch??"").toLowerCase().includes(branch)));
  return {ok:true,eligible:eligible.length,selected:eligible.slice(0,Number(limit)),will_replace_photoroom_1:true,will_replace_single_existing_cover:true};
}
export async function enqueueCovers(args:Record<string,unknown>){
  confirm(args);
  if(!Array.isArray(args.car_ids)||args.car_ids.length<1||args.car_ids.length>200||!args.car_ids.every(isId))throw new QueueError(400,"Provide 1–200 verified car UUIDs.");
  const ids=[...new Set(args.car_ids as string[])];
  const force=args.force===true;
  if(args.force!==undefined&&typeof args.force!=="boolean")throw new QueueError(400,"force must be boolean.");
  if(args.hero_title!==undefined&&(ids.length!==1||typeof args.hero_title!=="string"||args.hero_title.length>160))throw new QueueError(400,"hero_title allowed only for one car (max 160 chars).");
  if(args.font_mode!==undefined&&args.font_mode!=="black"&&args.font_mode!=="white")throw new QueueError(400,"Invalid font_mode.");
  const client=db();
  const {data:cars,error}=await client.from("cars").select(carCols).in("id",ids);check(error);
  const outcomes:Record<string,unknown>[]=[];
  for(const id of ids){
    const car=cars?.find(x=>x.id===id);
    if(!car||car.status!=="READY"||(!force&&hasBoth(car))){outcomes.push({car_id:id,status:"SKIPPED",reason:!car?"NOT_FOUND":car.status!=="READY"?"NOT_READY":"COVERS_COMPLETE"});continue}
    const {data,error}=await client.from(TABLE).insert({car_id:id,force,hero_title:args.hero_title??null,font_mode:args.font_mode??"black"}).select("id,status").single();
    if(error?.code==="23505"){outcomes.push({car_id:id,status:"SKIPPED",reason:"ALREADY_QUEUED"});continue}
    if(error){outcomes.push({car_id:id,status:"ERROR",reason:"INSERT_FAILED"});console.error("Queue insert",error);continue}
    outcomes.push({car_id:id,job_id:data?.id,status:"PENDING"});
  }
  return {ok:true,enqueued:outcomes.filter(x=>x.status==="PENDING").length,outcomes};
}
export async function coverQueueStatus(args:Record<string,unknown>={}){
  const client=db();const limit=Number(args.limit??30);
  if(!Number.isInteger(limit)||limit<1||limit>100)throw new QueueError(400,"limit must be 1–100.");
  const counts:Record<string,number>={};
  await Promise.all(STATES.map(async status=>{const {count,error}=await client.from(TABLE).select("id",{count:"exact",head:true}).eq("status",status);check(error);counts[status]=count??0;}));
  const {data,error}=await client.from(TABLE).select("id,car_id,status,stage,attempts,source_url,ig_url,meta_url,error,created_at,started_at,finished_at,cars(brand,model,variant,year,branch)").order("created_at",{ascending:false}).limit(limit);check(error);
  const {data:running,error:runningError}=await client.from(TABLE).select("id,car_id,status,stage,attempts,source_url,ig_url,meta_url,error,created_at,started_at,finished_at,cars(brand,model,variant,year,branch)").eq("status","RUNNING").limit(1);
  check(runningError);
  const {data:failed,error:failedError}=await client.from(TABLE).select("id,car_id,status,stage,attempts,source_url,ig_url,meta_url,error,created_at,started_at,finished_at,cars(brand,model,variant,year,branch)").eq("status","FAILED").order("finished_at",{ascending:false}).limit(10);
  check(failedError);
  const jobs=[...(running??[]),...(failed??[]),...(data??[])].filter((job,i,all)=>all.findIndex(x=>x.id===job.id)===i);
  return {ok:true,counts,jobs};
}
export async function stopCoverQueue(args:Record<string,unknown>){
  confirm(args);const {data,error}=await db().from(TABLE).update({status:"CANCELLED",stage:"CANCELLED",finished_at:new Date().toISOString()}).eq("status","PENDING").select("id");check(error);
  return {ok:true,cancelled:data?.length??0,message:"Running job continues. New enqueue can start a new batch."};
}
export async function retryCoverJob(args:Record<string,unknown>){
  confirm(args);if(!isId(args.job_id))throw new QueueError(400,"job_id must be an exact UUID.");
  const client=db();
  const {data:job,error}=await client.from(TABLE).select("*").eq("id",args.job_id).maybeSingle();check(error);
  if(!job)throw new QueueError(404,"Job not found.");
  const stale=job.status==="RUNNING"&&job.started_at&&Date.now()-Date.parse(job.started_at)>20*60_000;
  if(job.status!=="FAILED"&&!stale)throw new QueueError(409,"Only FAILED or RUNNING older than 20 minutes can be retried.");
  const {data:newer,error:newerError}=await client.from(TABLE).select("id").eq("car_id",job.car_id).gt("created_at",job.created_at).limit(1);check(newerError);
  if(newer?.length)throw new QueueError(409,"A newer job exists for this car; do not retry the older job. Enqueue a new approved job if needed.");
  if(args.accept_possible_charge!==true&&!job.source_url)throw new QueueError(409,"No saved checkpoint. Review possible Bria charge and explicitly accept_possible_charge.");
  // Old running claim is invalidated. Only operator can confirm stale recovery.
  let update=client.from(TABLE).update({status:"PENDING",stage:"QUEUED",claim_token:null,error:null,started_at:null,finished_at:null}).eq("id",job.id).eq("status",job.status);
  update=job.claim_token?update.eq("claim_token",job.claim_token):update.is("claim_token",null);
  const {data:changed,error:updateError}=await update.select("id").maybeSingle();
  if(updateError?.code==="23505")throw new QueueError(409,"Another active job already exists for this car.");
  check(updateError);if(!changed)throw new QueueError(409,"Job changed; refresh queue.");
  return {ok:true,job_id:job.id,status:"PENDING",reuses_checkpoint:Boolean(job.source_url)};
}
export async function processCoverQueue(){
  const client=db();
  const {data,error}=await client.rpc("adigsi_cover_claim");check(error);
  const job=(Array.isArray(data)?data[0]:data) as Job|undefined;
  if(!job)return {ok:true,processed:false};
  const patch=async(values:Record<string,unknown>)=>{
    const {data,error}=await client.from(TABLE).update(values).eq("id",job.id).eq("status","RUNNING").eq("claim_token",job.claim_token).select("id").maybeSingle();
    check(error);if(!data)throw new Error("Queue claim no longer active.");
  };
  const finish=(status:string,stage:string,extra:Record<string,unknown>={})=>patch({status,stage,finished_at:new Date().toISOString(),...extra});
  try{
    const {data:car,error}=await client.from("cars").select(carCols).eq("id",job.car_id).maybeSingle();check(error);
    // A crash after publishing but before marking the queue complete is recoverable.
    if(car?.ig_image_url?.endsWith(`adigsi-${job.id}-ig.jpg`)&&car.meta_image_url?.endsWith(`adigsi-${job.id}-meta.jpg`)){
      await finish("COMPLETED","DONE",{ig_url:car.ig_image_url,meta_url:car.meta_image_url});
      return {ok:true,processed:true,job_id:job.id,status:"COMPLETED",recovered:true};
    }
    if(!car||car.status!=="READY"||(!job.force&&hasBoth(car))){
      await finish("SKIPPED","SKIPPED",{error:"Not READY or covers already complete."});
      return {ok:true,processed:true,job_id:job.id,status:"SKIPPED"};
    }
    const logo=await getGarage88Logo();
    await patch({stage:job.source_url?"RECOVER_SOURCE":"BRIA"});
    const generated=await generateAdigsiAi(job.car_id,job.id,Boolean(job.source_url));
    const generatedResult=await generated.json() as {ok?:boolean;error?:string;cover_source_image_url?:string};
    if(!generated.ok||!generatedResult.ok||!generatedResult.cover_source_image_url)throw new Error(generatedResult.error??"Bria failed");
    const source=generatedResult.cover_source_image_url;
    await patch({source_url:source,stage:"SOURCE_SAVED"});
    await patch({stage:"RENDER"});
    const options:Record<string,unknown>={font_mode:job.font_mode};
    if(job.hero_title!==null)options.hero_title=job.hero_title;
    const request=new Request("https://garage88.site/internal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(options)});
    const response=await generateCovers(job.car_id,request,{jobId:job.id,sourceUrl:source,logoDataUrl:logo,force:job.force});
    const result=await response.json() as {ok?:boolean;skipped?:boolean;error?:string;ig_image_url?:string;meta_image_url?:string};
    if(result.skipped){await finish("SKIPPED","SKIPPED",{error:result.error});return {ok:true,processed:true,job_id:job.id,status:"SKIPPED"};}
    if(!response.ok||!result.ok)throw new Error(result.error??"Render failed");
    await finish("COMPLETED","DONE",{ig_url:result.ig_image_url,meta_url:result.meta_image_url,error:null});
    return {ok:true,processed:true,job_id:job.id,status:"COMPLETED"};
  }catch(e){
    console.error("ADIGSI job failed",job.id,e);
    // Avoid exposing vendor response bodies or credentials through chat/UI.
    await finish("FAILED","FAILED",{error:"Generation failed. See Worker logs; saved source can be reused if it still belongs to this job."});
    return {ok:false,processed:true,job_id:job.id,status:"FAILED"};
  }
}
export async function queueAction(action:unknown,args:Record<string,unknown>){
 switch(action){
  case "preview":return previewCovers(args);
  case "enqueue":return enqueueCovers(args);
  case "status":return coverQueueStatus(args);
  case "stop":return stopCoverQueue(args);
  case "retry":return retryCoverJob(args);
  default:throw new QueueError(400,"Unknown queue action.");
 }
}
