export const FIELDS=["brand","model","variant","color","odometer","branch","year","plate_number","transmission","fuel","credit_price","cash_price","dp"] as const;
const NUMBER_FIELDS=new Set(["odometer","year","credit_price","cash_price","dp"]);
export const BRANCHES=["AHA Gallery","AHA Nusantara","AHA Gajah Mada Cipondoh","AHA Gajah Mada Cipete","AHA Royal","Garage88 Kebayoran","Garage88 Basura","Garage88 Joglo","Garage88 Ciater","AHA ADEX"];
export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Row=Record<string,any>;
export const normalizePlate=(v:unknown)=>String(v??"").toUpperCase().replace(/[^A-Z0-9]/g,"");
const norm=(v:unknown)=>String(v??"").toLowerCase().trim().replace(/\s+/g," ");
const key=(v:unknown)=>norm(v).replace(/[^a-z0-9]/g,"");
const has=(v:unknown)=>v!==null&&v!==undefined&&String(v).trim()!=="";
const aliases:Record<string,string>={barito:"garage88kebayoran",kebayoran:"garage88kebayoran",nst:"ahanusantara",nusantara:"ahanusantara",gallery:"ahagallery",adex:"ahaadex",basura:"garage88basura",joglo:"garage88joglo",ciater:"garage88ciater",gmcipondoh:"ahagajahmadacipondoh",gmcipete:"ahagajahmadacipete",royal:"aharoyal"};
const cmp=(f:string,v:any)=>f==="branch"?(aliases[key(v)]??key(v)):["brand","model","plate_number"].includes(f)?key(v):norm(v);
export function validateChanges(value:unknown):Row {
  if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("corrections must be an object");
  const result:Row={};
  for(const [field,v] of Object.entries(value)){
    if(!FIELDS.includes(field as any))throw new Error("Unsupported correction: "+field);
    if(NUMBER_FIELDS.has(field)){
      if(typeof v!=="number"||!Number.isSafeInteger(v)||v<0|| (field==="year"&&(v<1900||v>new Date().getFullYear()+1)))throw new Error("Invalid numeric value: "+field);
      result[field]=v;
    }else{
      if(typeof v!=="string"||!v.trim()||v.trim().length>150)throw new Error("Invalid text value: "+field);
      const text=v.trim();
      if(field==="branch"&&!BRANCHES.includes(text))throw new Error("Unknown branch; do not guess");
      if(field==="fuel"&&!["Bensin","Diesel","Hybrid","Electric Vehicle"].includes(text))throw new Error("Invalid fuel");
      if(field==="plate_number"&&!/^[A-Z]{1,2}\s*\d{1,4}\s*[A-Z]{0,3}$/i.test(text))throw new Error("Invalid plate");
      result[field]=text;
    }
  }
  return result;
}
export function matchInventory(draft:Row, cars:Row[]){
  const p=normalizePlate(draft.plate_number);
  const exact=p?cars.filter(c=>normalizePlate(c.plate_number)===p):[];
  const possible=cars.filter(c=>{
    if(exact.some(e=>e.id===c.id))return false;
    const brand=has(draft.brand)&&cmp("brand",c.brand)===cmp("brand",draft.brand);
    const model=has(draft.model)&&cmp("model",c.model)===cmp("model",draft.model);
    const year=has(draft.year)&&String(c.year)===String(draft.year);
    const branch=has(draft.branch)&&cmp("branch",c.branch)===cmp("branch",draft.branch);
    const cp=normalizePlate(c.plate_number);
    if(p&&cp){
      const near=p.length===cp.length&&[...p].filter((x,i)=>x!==cp[i]).length===1;
      return brand&&model&&year&&branch&&near;
    }
    return brand&&model&&(year||branch);
  });
  const candidate=(c:Row)=>({
    id:c.id,brand:c.brand,model:c.model,variant:c.variant,year:c.year,branch:c.branch,plate_number:c.plate_number,
    status:c.status,publishable:c.status==="READY",detail_url:c.slug?`https://garage88.site/detail/${encodeURIComponent(c.slug)}`:null,
    match_type:exact.some(x=>x.id===c.id)?"EXACT_PLATE":"POSSIBLE",
    differences:FIELDS.filter(f=>has(draft[f])&&cmp(f,draft[f])!==cmp(f,c[f])).map(f=>({field:f,live:c[f]??null,telegram:draft[f]}))
  });
  const candidates=[...exact,...possible].slice(0,20).map(candidate);
  let decision:string;
  if(exact.length===1){
    const c=exact[0];
    const conflict=["brand","model","year"].some(f=>has(draft[f])&&has(c[f])&&cmp(f,draft[f])!==cmp(f,c[f]));
    decision=conflict?"POSSIBLE_DUPLICATE":c.status==="BOOKED"?"EXISTING_BOOKED":c.status==="READY"?(candidates[0].differences.length?"EXISTING_READY":"NO_CHANGES"):"EXISTING_OTHER_STATUS";
  }else decision=exact.length||possible.length?"POSSIBLE_DUPLICATE":p&&has(draft.brand)&&has(draft.model)&&has(draft.year)?"NEW_CANDIDATE":"NEEDS_REVIEW";
  return {decision,candidates,total_candidates:exact.length+possible.length,scanned:cars.length,checked_at:new Date().toISOString(),note:"Inventory database match (UCD uses READY as publishable); actual public page HTTP availability not checked. NEW_CANDIDATE does not guarantee no duplicate. Never publish or change status based only on this result."};
}
export function validateOrder(order:unknown, photos:Row[]):string[]{
  if(!Array.isArray(order)||order.length!==photos.length||order.length<1||order.length>24||order.some(id=>typeof id!=="string"||!UUID.test(id))||new Set(order).size!==order.length||order.some(id=>!photos.some(p=>p.id===id)))throw new Error("Photo order must contain every current photo ID once, including unselected.");
  const selected=new Set(photos.filter(p=>p.is_selected).map(p=>p.id));
  if(JSON.stringify(order.filter(id=>!selected.has(id)))!==JSON.stringify(photos.filter(p=>!p.is_selected).map(p=>p.id)))throw new Error("Keep unselected photos in their original relative order");
  return order;
}
export function publicPhotoSnapshot(photos:Row[]){
  return photos.map(p=>({id:p.id,photo_sequence:p.photo_sequence,is_selected:p.is_selected,upload_status:p.upload_status}));
}
