import type { APIRoute } from "astro";
import { auth,db,json,errorResponse,requireId,body, applyReview } from "../../../../../../../lib/telegramDirectServer";
export const prerender = false;
export const POST:APIRoute=async({params,request})=>{
  try { auth(request); return json(await applyReview(db(),requireId(params.id),await body(request))); }
  catch(e){return errorResponse(e);}
};
