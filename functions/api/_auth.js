// 공통 세션 쿠키(HMAC-SHA256) 및 OAuth 헬퍼 (Cloudflare Pages Functions용)

export const SESSION_COOKIE = "mf_session";
export const STATE_COOKIE = "mf_oauth_state";
const SESSION_TTL_SEC = 60 * 60 * 24 * 14; // 14일

export function parseCookies(request) {
  const raw = request.headers.get("cookie") || "";
  const map = {};
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) map[k] = decodeURIComponent(v);
  }
  return map;
}

function toBase64Url(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmacSign(secret, data) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return toBase64Url(new Uint8Array(sig));
}

export function getSessionSecret(env) {
  return String(env?.AUTH_SESSION_SECRET || env?.SESSION_SECRET || "").trim();
}

export async function createSessionToken(env, user) {
  const secret = getSessionSecret(env);
  if (!secret) throw new Error("AUTH_SESSION_SECRET 환경변수가 설정되지 않았습니다.");
  const payload = {
    email: String(user.email || "").toLowerCase(),
    name: String(user.name || ""),
    provider: String(user.provider || ""),
    role: String(user.role || "member"),
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC,
  };
  const body = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await hmacSign(secret, body);
  return `${body}.${sig}`;
}

export async function readSessionFromRequest(request, env) {
  const secret = getSessionSecret(env);
  if (!secret) return null;
  const cookies = parseCookies(request);
  const token = cookies[SESSION_COOKIE];
  if (!token || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = await hmacSign(secret, body);
  if (sig !== expected) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(body)));
    if (!parsed?.email || !parsed?.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function buildCookieHeader(name, value, maxAgeSec, isSecure) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSec}`,
  ];
  if (isSecure) parts.push("Secure");
  return parts.join("; ");
}

export function isEmailAllowed(env, email) {
  const raw = String(env?.ALLOWED_EMAILS || "").trim();
  if (!raw) return true; // 비워두면 누구나 가입·로그인 허용
  const list = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(String(email || "").trim().toLowerCase());
}

export function resolveRole(env, email) {
  const raw = String(env?.ADMIN_EMAILS || "").trim();
  if (!raw) return "member";
  const admins = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(String(email || "").trim().toLowerCase()) ? "owner" : "member";
}

export function getConfiguredProviders(env) {
  const hasSecret = Boolean(getSessionSecret(env));
  return {
    kakao: hasSecret && Boolean(String(env?.KAKAO_CLIENT_ID || "").trim()),
    google:
      hasSecret &&
      Boolean(String(env?.GOOGLE_CLIENT_ID || "").trim()) &&
      Boolean(String(env?.GOOGLE_CLIENT_SECRET || "").trim()),
  };
}
