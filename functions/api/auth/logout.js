// Cloudflare Pages Function: POST / GET /api/auth/logout
import { SESSION_COOKIE, buildCookieHeader } from "../_auth.js";

function clearResponse(request) {
  const isSecure = new URL(request.url).protocol === "https:";
  return new Response(JSON.stringify({ status: "logged_out" }), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Set-Cookie": buildCookieHeader(SESSION_COOKIE, "", 0, isSecure),
    },
  });
}

export async function onRequestPost(context) {
  return clearResponse(context.request);
}

export async function onRequestGet(context) {
  const isSecure = new URL(context.request.url).protocol === "https:";
  return new Response(null, {
    status: 302,
    headers: {
      Location: "/",
      "Cache-Control": "no-store",
      "Set-Cookie": buildCookieHeader(SESSION_COOKIE, "", 0, isSecure),
    },
  });
}
