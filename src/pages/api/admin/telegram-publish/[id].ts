import type { APIRoute } from "astro";
import { publishPostNew } from "../../../../lib/telegramPublishPostNew";
export const prerender = false;
const ADMIN_KEY = "garage88";
export const POST: APIRoute = async ({params,request}) => {
  const id=params.id??"";
  if(!id)return Response.json({ok:false,error:"ID draft tidak ditemukan."},{status:400});
  let form:FormData;
  try{form=await request.formData();}catch{return Response.json({ok:false,error:"Invalid form"},{status:400});}
  if(String(form.get("key")??"")!==ADMIN_KEY)return Response.json({ok:false,error:"Akses admin tidak valid."},{status:403});
  return publishPostNew(id);
};
