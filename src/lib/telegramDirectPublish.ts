import { db,loadReview,checkMatch,HttpError } from "./telegramDirectServer";
import { publicPhotoSnapshot } from "./telegramDirectRules";
import { publishPostNew } from "./telegramPublishPostNew";
type Input=Record<string,any>;
type DB=ReturnType<typeof db>;
async function result(client:DB,id:string){
  const {data:d,error}=await client.from("telegram_car_inputs").select("resulting_car_id,publish_status,cleanup_status,plate_number,description").eq("id",id).maybeSingle();
  if(error||!d||d.publish_status!=="PUBLISHED"||!d.resulting_car_id)throw new HttpError(409,"Publish not verified. Read draft before retry; do not repeat automatically.");
  const {data:c,error:e}=await client.from("cars").select("id,slug,status,brand,model,variant,year,plate_number,description").eq("id",d.resulting_car_id).maybeSingle();
  const {data:images,error:i}=await client.from("car_images").select("sort_order,image_url").eq("car_id",d.resulting_car_id).order("sort_order");
  if(e||i||!c||c.status!=="READY"||!images?.length||images.length>10||images.some((p,index)=>p.sort_order!==index+1)||!c.slug)throw new HttpError(409,"Published draft found, but READY/gallery verification failed; inspect manually, do not retry.");
  return {success:true,published:true,car_id:c.id,status:c.status,brand:c.brand,model:c.model,variant:c.variant,year:c.year,photo_count:images.length,cleanup_status:d.cleanup_status,plate_number:c.plate_number,plate_verified:!!d.plate_number&&d.plate_number===c.plate_number,description_verified:!!d.description&&d.description===c.description,detail_url:`https://garage88.site/detail/${encodeURIComponent(c.slug)}`,verification:"Database READY and gallery verified; public HTTP page not checked."};
}
export async function directPublish(client:DB,id:string,input:Input){
  if(input.confirm!==true||input.decision!=="POST_NEW")throw new HttpError(400,"Explicit approval of POST_NEW required");
  const {draft,photos}=await loadReview(client,id);
  if(draft.publish_status==="PUBLISHED")return {...await result(client,id),already_published:true};
  if(draft.status!=="NEEDS_REVIEW"||draft.publish_status!=="NOT_STARTED"||draft.resulting_car_id||draft.review_decision!=="REVIEW_MANUAL"||draft.direct_review_result?.source!=="CHATGPT_DIRECT")throw new HttpError(409,"Draft not ready for direct publish. Check manually; no changes made.");
  if(!input.expected_updated_at||input.expected_updated_at!==draft.updated_at||!Array.isArray(input.expected_photo_snapshot)||JSON.stringify(publicPhotoSnapshot(input.expected_photo_snapshot))!==JSON.stringify(publicPhotoSnapshot(photos)))throw new HttpError(409,"Draft/photos changed; refresh and approve again.");
  if(!Array.isArray(draft.direct_review_result.photo_order)||JSON.stringify(draft.direct_review_result.photo_order)!==JSON.stringify(photos.map(p=>p.id))||!photos.some(p=>p.is_selected)||photos.some(p=>p.is_selected&&p.upload_status!=="UPLOADED"))throw new HttpError(409,"Photo review/order incomplete; review again.");
  const description=typeof input.public_description==="string"?input.public_description.trim():"";
  if(!description||description.length>15000||String(draft.branch??"").trim()&&description.toLowerCase().includes(String(draft.branch).toLowerCase()))throw new HttpError(400,"Reviewed public description required, without branch (max 15000 characters).");
  // Fresh full inventory check before atomic claim. No auto-update/ignore.
  const match=await checkMatch(client,id,{});
  if(match.decision!=="NEW_CANDIDATE"||match.total_candidates!==0)throw new HttpError(409,"Existing or uncertain listing detected; inspect manually, no changes made.");
  const response=await publishPostNew(id,async()=>{
    const {data,error}=await client.rpc("telegram_direct_claim_post_new",{p_input_id:id,p_expected_updated_at:input.expected_updated_at,p_expected_photo_snapshot:publicPhotoSnapshot(photos),p_public_description:description});
    if(error)throw Error("Direct claim rejected; read draft before retry");
    return data;
  });
  if(!response.ok){
    // A timeout/failure may occur after finalization. Never report success without re-reading or blindly retry.
    try{return await result(client,id);}catch{throw new HttpError(409,"Publication not verified. Inspect draft state and do not retry automatically.");}
  }
  return result(client,id);
}
