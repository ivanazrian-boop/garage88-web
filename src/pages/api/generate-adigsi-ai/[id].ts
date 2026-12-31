import type { APIRoute } from "astro";
import { generateAdigsiAi } from "../../../lib/adigsiBriaServer";
export const prerender = false;
export const POST: APIRoute = ({params}) => generateAdigsiAi(params.id);
