import type { APIRoute } from "astro";
import { generateCovers } from "../../../lib/adigsiCoverRenderServer";
export const prerender = false;
export const POST: APIRoute = ({params,request}) => generateCovers(params.id,request);
