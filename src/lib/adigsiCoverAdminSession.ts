import { env } from "cloudflare:workers";

export const COVER_COOKIE = "adigsi_cover_session";
export const COVER_COOKIE_PATH = "/api/ucd/v1/covers/queue";
export const COVER_SESSION_AGE = 86400;

async function signature(value: string) {
  const token = (env as unknown as Record<string, unknown>).ADIGSI_COVER_TOKEN;
  if (typeof token !== "string" || token.length < 32) return null;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(token),
    { name: "HMAC", hash: "SHA-256" },
    false, ["sign"]
  );

  const bytes = await crypto.subtle.sign(
    "HMAC", key, encoder.encode("adigsi-admin-v1:" + value)
  );

  return Array.from(new Uint8Array(bytes),
    b => b.toString(16).padStart(2, "0")).join("");
}

export async function issueCoverAdminSession() {
  const value = (Date.now() + COVER_SESSION_AGE * 1000) + "." + crypto.randomUUID();
  const sig = await signature(value);
  return sig ? value + "." + sig : null;
}

export async function verifyCoverAdminSession(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return false;

  const value = request.headers.get("cookie")
    ?.split(";").map(x => x.trim())
    .find(x => x.startsWith(COVER_COOKIE + "="))
    ?.slice(COVER_COOKIE.length + 1);

  if (!value) return false;

  const [exp, nonce, sig, ...extra] = value.split(".");
  if (extra.length || !/^\d{13}$/.test(exp) || !nonce ||
      !sig || !/^[a-f0-9]{64}$/.test(sig) ||
      Number(exp) <= Date.now()) return false;

  const expected = await signature(exp + "." + nonce);
  if (!expected) return false;

  let diff = 0;
  for (let i = 0; i < 64; i++)
    diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);

  return diff === 0;
}
