import type {APIRoute} from "astro";
import {queueAuth,queueError,queueJson,processCoverQueue} from "../../../../../lib/adigsiCoverQueueServer";
export const prerender=false;
export const POST:APIRoute=async({request})=>{try{queueAuth(request);return queueJson(await processCoverQueue());}catch(e){return queueError(e);}};
