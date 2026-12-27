import type {APIRoute} from "astro";
import {env} from "cloudflare:workers";
import {auth,db,json,errorResponse,requireId,body,listReviews,inspectReview,checkMatch,applyReview,readPhoto,HttpError,HEADERS} from "../../../../../lib/telegramDirectServer";
import {directPublish} from "../../../../../lib/telegramDirectPublish";
import {TOOLS} from "../../../../../lib/telegramDirectTools";
export const prerender=false;
const versions=["2025-03-26","2025-06-18","2025-11-25"];
const info={name:"Garage88 Telegram Reviewer",version:"1.2.0"};
const text=(v:unknown)=>({type:"text",text:JSON.stringify(v)});
function validateOrigin(request:Request){
  const origin=request.headers.get("origin");
  const allowed=[new URL(request.url).origin,"https://chatgpt.com",...String((env as unknown as Record<string,unknown>).UCD_TELEGRAM_ALLOWED_ORIGINS??"").split(",").map(x=>x.trim()).filter(Boolean)];
  if(origin&&!allowed.includes(origin))throw new HttpError(403,"Origin not allowed");
}
function rpc(id:unknown,result:unknown){return json({jsonrpc:"2.0",id,result});}
function rpcErr(id:unknown,code:number,message:string){return json({jsonrpc:"2.0",id,error:{code,message}});}
function base64(bytes:Uint8Array){let binary=""; for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary);}
export const GET:APIRoute=async({request})=>{try{validateOrigin(request);auth(request);return new Response(null,{status:405,headers:{...HEADERS,Allow:"POST"}});}catch(e){return errorResponse(e);}};
export const POST:APIRoute=async({request})=>{
  try{validateOrigin(request);auth(request);}catch(e){return errorResponse(e);}
  let msg:Record<string,any>;
  try{msg=await body(request);}catch{return rpcErr(null,-32700,"Invalid JSON request");}
  const id=msg.id??null;
  if(msg.jsonrpc!=="2.0"||typeof msg.method!=="string")return rpcErr(id,-32600,"Invalid request");
  if(msg.method==="notifications/initialized"||msg.method.startsWith("notifications/"))return new Response(null,{status:202,headers:HEADERS});
  if(msg.method==="initialize"){
    const requested=msg.params?.protocolVersion;
    return rpc(id,{protocolVersion:versions.includes(requested)?requested:"2025-11-25",capabilities:{tools:{listChanged:false}},serverInfo:info,instructions:"Private staging reviewer. Read first, confirm with user before apply. Publish only after explicit approval of a reviewed POST_NEW listing."});
  }
  if(msg.method==="ping")return rpc(id,{});
  if(msg.method==="tools/list")return rpc(id,{tools:TOOLS});
  if(msg.method!=="tools/call")return rpcErr(id,-32601,"Method not found");
  const name=msg.params?.name;
  const args=msg.params?.arguments??{};
  if(!TOOLS.some(t=>t.name===name)||!args||typeof args!=="object"||Array.isArray(args))return rpcErr(id,-32602,"Unknown tool or invalid arguments");
  try{
    const client=db();
    if(name==="get_telegram_review_photo"){
      const data=await readPhoto(client,requireId(args.id),requireId(args.photo_id));
      return rpc(id,{content:[text({photo_id:args.photo_id,input_id:args.id}),{type:"image",data:base64(data.bytes),mimeType:data.mime}]});
    }
    let result:unknown;
    if(name==="list_telegram_reviews")result=await listReviews(client,args.page??1,args.limit??10);
    else if(name==="get_telegram_review")result=await inspectReview(client,requireId(args.id));
    else if(name==="check_telegram_live_inventory")result=await checkMatch(client,requireId(args.id),args.corrections??{});
    else if(name==="apply_telegram_review")result=await applyReview(client,requireId(args.id),args);
    else if(name==="publish_telegram_review")result=await directPublish(client,requireId(args.id),args);
    else return rpcErr(id,-32602,"Unknown tool");
    return rpc(id,{content:[text(result)]});
  }catch(e){
    return rpc(id,{isError:true,content:[text({success:false,message:e instanceof HttpError?e.message:"Review failed; inspect backend logs."})]});
  }
};
