import type { APIRoute } from "astro";
import { auth,db,json,errorResponse,requireId,body, checkMatch } from "../../../../../../../lib/telegramDirectServer";
export const prerender = false;
export const POST:APIRoute=async({params,request})=>{
  try { auth(request); const input=await body(request); return json({success:true,...await checkMatch(db(),requireId(params.id),input.corrections??{})}); }
  catch(e){return errorResponse(e);}
};
