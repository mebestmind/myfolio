// Cloudflare Pages Function: GET /api/auth/me
import { readSessionFromRequest, getConfiguredProviders } from "../_auth.js";

export async function onRequestGet(context) {
  const session = await readSessionFromRequest(context.request, context.env);
  const providers = getConfiguredProviders(context.env);
  const allowlistEnabled = Boolean(String(context.env?.ALLOWED_EMAILS || "").trim());

  return new Response(
    JSON.stringify({
      authenticated: Boolean(session),
      user: session
        ? {
            email: session.email,
            name: session.name,
            provider: session.provider,
            role: session.role,
          }
        : null,
      providers,
      allowlist_enabled: allowlistEnabled,
    }),
    {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    }
  );
}
