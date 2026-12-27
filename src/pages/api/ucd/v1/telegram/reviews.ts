import type { APIRoute } from "astro";
import { auth,db,json,errorResponse,requireId,listReviews } from "../../../../../lib/telegramDirectServer";
export const prerender = false;
export const GET:APIRoute=async({url,request})=>{
  try { auth(request); return json({success:true,...await listReviews(db(),Number(url.searchParams.get("page")||1),Number(url.searchParams.get("limit")||10))}); }
  catch(e){return errorResponse(e);}
};
