import type { APIRoute } from "astro";
import { auth,db,json,errorResponse,requireId,inspectReview } from "../../../../../../lib/telegramDirectServer";
export const prerender = false;
export const GET:APIRoute=async({params,request})=>{
  try { auth(request); return json({success:true,...await inspectReview(db(),requireId(params.id))}); }
  catch(e){return errorResponse(e);}
};
