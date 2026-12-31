import { env } from "cloudflare:workers";
import {verifyCoverAdminSession} from "../../../../../lib/adigsiCoverAdminSession";
import type {APIRoute} from "astro";
import {QueueError,queueAuth,queueBody,queueAction,queueError,queueJson,coverQueueStatus} from "../../../../../lib/adigsiCoverQueueServer";
export const prerender=false;
export const GET:APIRoute=async({request})=>{try{queueAuth(request);return queueJson(await coverQueueStatus());}catch(e){return queueError(e);}};
export const POST:APIRoute=async({request})=>{try{
    if(request.headers.has("Authorization")) {
      const stockToken = (env as unknown as Record<string, unknown>).UCD_INVENTORY_WRITE_TOKEN;
      const stockConnector =
        typeof stockToken === "string" &&
        stockToken.length >= 32 &&
        !request.headers.has("Origin") &&
        request.headers.get("Authorization") === "Bearer " + stockToken;

      if (!stockConnector) queueAuth(request);
    } else if(!await verifyCoverAdminSession(request)) {
      throw new QueueError(401,"Refresh halaman admin.");
    }
    const args=await queueBody(request);return queueJson(await queueAction(args.action,args));}catch(e){return queueError(e);}};
