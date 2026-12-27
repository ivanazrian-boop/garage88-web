import type { APIRoute } from "astro";
import {auth,db,json,errorResponse,requireId,body} from "../../../../../../../lib/telegramDirectServer";
import {directPublish} from "../../../../../../../lib/telegramDirectPublish";
export const prerender=false;
export const POST:APIRoute=async({params,request})=>{
  try{auth(request);return json(await directPublish(db(),requireId(params.id),await body(request)));}catch(e){return errorResponse(e);}
};
