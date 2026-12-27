import type { APIRoute } from "astro";
import { auth,db,json,errorResponse,requireId,HEADERS, readPhoto } from "../../../../../../../../lib/telegramDirectServer";
export const prerender = false;
export const GET:APIRoute=async({params,request})=>{
  try { auth(request); const photo=await readPhoto(db(),requireId(params.id),requireId(params.photoId)); return new Response(photo.bytes.buffer as ArrayBuffer,{headers:{...HEADERS,"Content-Type":photo.mime}}); }
  catch(e){return errorResponse(e);}
};
