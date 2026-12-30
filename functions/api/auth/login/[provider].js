// Cloudflare Pages Function: GET /api/auth/login/:provider (kakao | google)
import { STATE_COOKIE, buildCookieHeader } from "../../_auth.js";

function randomState() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function onRequestGet(context) {
  const provider = String(context.params?.provider || "").toLowerCase();
  const url = new URL(context.request.url);
  const origin = url.origin;
  const isSecure = url.protocol === "https:";
  const state = randomState();
  const redirectUri = `${origin}/api/auth/callback/${provider}`;

  let authUrl = "";
  if (provider === "kakao") {
    const clientId = String(context.env?.KAKAO_CLIENT_ID || "").trim();
    if (!clientId) {
      return new Response("KAKAO_CLIENT_ID 환경변수가 설정되지 않았습니다.", { status: 503 });
    }
    const qs = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      state,
      scope: "account_email profile_nickname",
    });
    authUrl = `https://kauth.kakao.com/oauth/authorize?${qs.toString()}`;
  } else if (provider === "google") {
    const clientId = String(context.env?.GOOGLE_CLIENT_ID || "").trim();
    if (!clientId) {
      return new Response("GOOGLE_CLIENT_ID 환경변수가 설정되지 않았습니다.", { status: 503 });
    }
    const qs = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      state,
      scope: "openid email profile",
      prompt: "select_account",
    });
    authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${qs.toString()}`;
  } else {
    return new Response("지원하지 않는 로그인 공급자입니다.", { status: 404 });
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: authUrl,
      "Cache-Control": "no-store",
      "Set-Cookie": buildCookieHeader(STATE_COOKIE, `${provider}:${state}`, 600, isSecure),
    },
  });
}
