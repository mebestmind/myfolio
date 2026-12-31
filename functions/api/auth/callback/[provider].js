// Cloudflare Pages Function: GET /api/auth/callback/:provider (kakao | google)
import {
  SESSION_COOKIE,
  STATE_COOKIE,
  parseCookies,
  createSessionToken,
  buildCookieHeader,
  isEmailAllowed,
  resolveRole,
} from "../../_auth.js";

function redirectWithError(origin, code, extra = {}) {
  const qs = new URLSearchParams({ auth_error: code, ...extra });
  return new Response(null, {
    status: 302,
    headers: {
      Location: `${origin}/?${qs.toString()}`,
      "Cache-Control": "no-store",
    },
  });
}

export async function onRequestGet(context) {
  const provider = String(context.params?.provider || "").toLowerCase();
  const url = new URL(context.request.url);
  const origin = url.origin;
  const isSecure = url.protocol === "https:";
  const code = url.searchParams.get("code") || "";
  const state = url.searchParams.get("state") || "";

  if (!code || !state) {
    return redirectWithError(origin, "missing_code", { provider });
  }

  const cookies = parseCookies(context.request);
  const expectedState = cookies[STATE_COOKIE] || "";
  if (expectedState !== `${provider}:${state}`) {
    return redirectWithError(origin, "invalid_state", { provider });
  }

  const redirectUri = `${origin}/api/auth/callback/${provider}`;
  let email = "";
  let name = "";

  try {
    if (provider === "kakao") {
      const clientId = String(context.env?.KAKAO_CLIENT_ID || "").trim();
      const clientSecret = String(context.env?.KAKAO_CLIENT_SECRET || "").trim();
      const form = new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        redirect_uri: redirectUri,
        code,
      });
      if (clientSecret) form.set("client_secret", clientSecret);

      const tokRes = await fetch("https://kauth.kakao.com/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
        body: form.toString(),
      });
      const tok = await tokRes.json();
      if (!tok?.access_token) {
        return redirectWithError(origin, "token_failed", {
          provider,
          detail: String(tok?.error_code || tok?.error || ""),
        });
      }

      const meRes = await fetch("https://kapi.kakao.com/v2/user/me", {
        headers: { Authorization: `Bearer ${tok.access_token}` },
      });
      const me = await meRes.json();
      const kakaoId = me?.id ? String(me.id) : "";
      email = String(me?.kakao_account?.email || "").trim().toLowerCase();
      if (!email && kakaoId) {
        email = `kakao_${kakaoId}@kakao.local`;
      }
      name = String(me?.kakao_account?.profile?.nickname || me?.properties?.nickname || "").trim();
    } else if (provider === "google") {
      const clientId = String(context.env?.GOOGLE_CLIENT_ID || "").trim();
      const clientSecret = String(context.env?.GOOGLE_CLIENT_SECRET || "").trim();
      const form = new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        code,
      });
      const tokRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      });
      const tok = await tokRes.json();
      if (!tok?.access_token) {
        return redirectWithError(origin, "token_failed", {
          provider,
          detail: String(tok?.error_code || tok?.error || ""),
        });
      }

      const meRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { Authorization: `Bearer ${tok.access_token}` },
      });
      const me = await meRes.json();
      email = String(me?.email || "").trim().toLowerCase();
      name = String(me?.name || "").trim();
    } else {
      return redirectWithError(origin, "unsupported_provider");
    }

    if (!email) {
      return redirectWithError(origin, "no_email", { provider });
    }

    if (!isEmailAllowed(context.env, email)) {
      return redirectWithError(origin, "not_allowed", { provider, email });
    }

    const token = await createSessionToken(context.env, {
      email,
      name: name || email.split("@")[0],
      provider,
      role: resolveRole(context.env, email),
    });

    const headers = new Headers({
      Location: `${origin}/`,
      "Cache-Control": "no-store",
    });
    headers.append("Set-Cookie", buildCookieHeader(SESSION_COOKIE, token, 60 * 60 * 24 * 14, isSecure));
    headers.append("Set-Cookie", buildCookieHeader(STATE_COOKIE, "", 0, isSecure));
    return new Response(null, { status: 302, headers });
  } catch {
    return redirectWithError(origin, "callback_error", { provider });
  }
}
