import type {APIRoute} from "astro";
import {queueAuth,queueBody,queueAction,queueError,queueJson,QueueError} from "../../../../../lib/adigsiCoverQueueServer";
export const prerender=false;
const tools=[
 {name:"preview_missing_covers",description:"Read-only READY inventory missing either cover, excluding active jobs. Show exact selected cars before enqueue; PhotoRoom 1 is replaced with Bria and both covers are generated, including replacing a single existing cover.",inputSchema:{type:"object",properties:{limit:{type:"integer",minimum:1,maximum:200},branch:{type:"string"}},additionalProperties:false}},
 {name:"enqueue_ai_covers",description:"Only after explicit approval of the exact car list and possible Bria charges. PhotoRoom 1 is overwritten. Use verified UUIDs. force=true replaces complete covers, also requires explicit approval. Carries out no posting.",inputSchema:{type:"object",properties:{car_ids:{type:"array",items:{type:"string",format:"uuid"},minItems:1,maxItems:200},confirm:{type:"boolean"},force:{type:"boolean"},hero_title:{type:"string",maxLength:160},font_mode:{type:"string",enum:["black","white"]}},required:["car_ids","confirm"],additionalProperties:false}},
 {name:"get_cover_queue",description:"Read queue counts, results, job UUIDs and failure states.",inputSchema:{type:"object",properties:{limit:{type:"integer",minimum:1,maximum:100}},additionalProperties:false}},
 {name:"stop_cover_queue",description:"Only after explicit approval; cancels pending jobs only. Running job completes.",inputSchema:{type:"object",properties:{confirm:{type:"boolean"}},required:["confirm"],additionalProperties:false}},
 {name:"retry_cover_job",description:"Only after exact job approval. FAILED or RUNNING older than 20 minutes. A saved source is reused if still owned by the job; without a checkpoint explicitly confirm possible new Bria charge.",inputSchema:{type:"object",properties:{job_id:{type:"string",format:"uuid"},confirm:{type:"boolean"},accept_possible_charge:{type:"boolean"}},required:["job_id","confirm"],additionalProperties:false}},
];
const actions:Record<string,string>={preview_missing_covers:"preview",enqueue_ai_covers:"enqueue",get_cover_queue:"status",stop_cover_queue:"stop",retry_cover_job:"retry"};
export const GET:APIRoute=async({request})=>{try{queueAuth(request);return new Response(null,{status:405,headers:{Allow:"POST"}})}catch(e){return queueError(e)}};
export const POST:APIRoute=async({request})=>{
 try{queueAuth(request)}catch(e){return queueError(e)}
 let message:Record<string,unknown>;try{message=await queueBody(request)}catch{return queueJson({jsonrpc:"2.0",id:null,error:{code:-32700,message:"Invalid JSON"}})}
 const id=message.id??null;
 const rpc=(result:unknown)=>queueJson({jsonrpc:"2.0",id,result});
 const err=(code:number,message:string)=>queueJson({jsonrpc:"2.0",id,error:{code,message}});
 const method=message.method;
 if(message.jsonrpc!=="2.0"||typeof method!=="string")return err(-32600,"Invalid request");
 if(method.startsWith("notifications/"))return new Response(null,{status:202});
 const params=(message.params??{}) as Record<string,unknown>;
 if(method==="initialize"){
  const version=params.protocolVersion;
  return rpc({protocolVersion:["2025-03-26","2025-06-18","2025-11-25"].includes(String(version))?version:"2025-11-25",capabilities:{tools:{listChanged:false}},serverInfo:{name:"Garage88 ADIGSI Cover Queue",version:"1.0.1"},instructions:"Preview cars, confirm exact list and potential paid Bria calls before enqueuing. Status only until user asks another action."});
 }
 if(method==="ping")return rpc({});
 if(method==="tools/list")return rpc({tools});
 if(method!=="tools/call")return err(-32601,"Method not found");
 const name=String(params.name??"");const args=params.arguments??{};
 if(!Object.hasOwn(actions,name)||!args||typeof args!=="object"||Array.isArray(args))return err(-32602,"Invalid tool or arguments");
 try{return rpc({content:[{type:"text",text:JSON.stringify(await queueAction(actions[name],args as Record<string,unknown>))}]});}
 catch(e){console.error("Cover MCP",e);return rpc({isError:true,content:[{type:"text",text:JSON.stringify({ok:false,error:e instanceof QueueError?e.message:"Queue operation failed."})}]});}
};
