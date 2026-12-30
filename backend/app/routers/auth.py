import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Any, Dict, Optional
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, RedirectResponse

router = APIRouter(prefix="/api/auth", tags=["auth"])

SESSION_COOKIE = "mf_session"
STATE_COOKIE = "mf_oauth_state"
SESSION_TTL_SEC = 60 * 60 * 24 * 14


def _b64u_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64u_decode(text: str) -> bytes:
    pad = "=" * ((4 - len(text) % 4) % 4)
    return base64.urlsafe_b64decode(text + pad)


def _session_secret() -> str:
    return os.getenv("AUTH_SESSION_SECRET", "").strip()


def _sign(secret: str, body: str) -> str:
    mac = hmac.new(secret.encode("utf-8"), body.encode("utf-8"), hashlib.sha256).digest()
    return _b64u_encode(mac)


def create_session_token(user: Dict[str, Any]) -> str:
    secret = _session_secret()
    if not secret:
        raise RuntimeError("AUTH_SESSION_SECRET 환경변수가 설정되지 않았습니다.")
    payload = {
        "email": str(user.get("email", "")).lower(),
        "name": str(user.get("name", "")),
        "provider": str(user.get("provider", "")),
        "role": str(user.get("role", "member")),
        "exp": int(time.time()) + SESSION_TTL_SEC,
    }
    body = _b64u_encode(json.dumps(payload, ensure_ascii=False).encode("utf-8"))
    return f"{body}.{_sign(secret, body)}"


def read_session_from_request(request: Request) -> Optional[Dict[str, Any]]:
    secret = _session_secret()
    if not secret:
        return None
    token = request.cookies.get(SESSION_COOKIE, "")
    if not token or "." not in token:
        return None
    body, sig = token.split(".", 1)
    if not hmac.compare_digest(sig, _sign(secret, body)):
        return None
    try:
        parsed = json.loads(_b64u_decode(body).decode("utf-8"))
        if not parsed.get("email") or int(parsed.get("exp", 0)) < int(time.time()):
            return None
        return parsed
    except Exception:
        return None


def _is_email_allowed(email: str) -> bool:
    raw = os.getenv("ALLOWED_EMAILS", "").strip()
    if not raw:
        return True
    allowed = [s.strip().lower() for s in raw.split(",") if s.strip()]
    return email.strip().lower() in allowed


def _resolve_role(email: str) -> str:
    raw = os.getenv("ADMIN_EMAILS", "").strip()
    if not raw:
        return "member"
    admins = [s.strip().lower() for s in raw.split(",") if s.strip()]
    return "owner" if email.strip().lower() in admins else "member"


def _configured_providers() -> Dict[str, bool]:
    has_secret = bool(_session_secret())
    return {
        "kakao": has_secret and bool(os.getenv("KAKAO_CLIENT_ID", "").strip()),
        "google": has_secret
        and bool(os.getenv("GOOGLE_CLIENT_ID", "").strip())
        and bool(os.getenv("GOOGLE_CLIENT_SECRET", "").strip()),
    }


@router.get("/me")
def auth_me(request: Request):
    session = read_session_from_request(request)
    return {
        "authenticated": bool(session),
        "user": {
            "email": session["email"],
            "name": session.get("name", ""),
            "provider": session.get("provider", ""),
            "role": session.get("role", "member"),
        }
        if session
        else None,
        "providers": _configured_providers(),
        "allowlist_enabled": bool(os.getenv("ALLOWED_EMAILS", "").strip()),
    }


@router.post("/logout")
def auth_logout_post():
    res = JSONResponse({"status": "logged_out"})
    res.delete_cookie(SESSION_COOKIE, path="/")
    return res


@router.get("/logout")
def auth_logout_get():
    res = RedirectResponse(url="/", status_code=302)
    res.delete_cookie(SESSION_COOKIE, path="/")
    return res


@router.get("/login/{provider}")
def auth_login(provider: str, request: Request):
    prov = provider.lower()
    origin = str(request.base_url).rstrip("/")
    state = secrets.token_hex(16)
    redirect_uri = f"{origin}/api/auth/callback/{prov}"

    if prov == "kakao":
        client_id = os.getenv("KAKAO_CLIENT_ID", "").strip()
        if not client_id:
            raise HTTPException(status_code=503, detail="KAKAO_CLIENT_ID가 설정되지 않았습니다.")
        qs = urlencode(
            {
                "response_type": "code",
                "client_id": client_id,
                "redirect_uri": redirect_uri,
                "state": state,
                "scope": "account_email profile_nickname",
            }
        )
        auth_url = f"https://kauth.kakao.com/oauth/authorize?{qs}"
    elif prov == "google":
        client_id = os.getenv("GOOGLE_CLIENT_ID", "").strip()
        if not client_id:
            raise HTTPException(status_code=503, detail="GOOGLE_CLIENT_ID가 설정되지 않았습니다.")
        qs = urlencode(
            {
                "response_type": "code",
                "client_id": client_id,
                "redirect_uri": redirect_uri,
                "state": state,
                "scope": "openid email profile",
                "prompt": "select_account",
            }
        )
        auth_url = f"https://accounts.google.com/o/oauth2/v2/auth?{qs}"
    else:
        raise HTTPException(status_code=404, detail="지원하지 않는 로그인 공급자입니다.")

    res = RedirectResponse(url=auth_url, status_code=302)
    res.set_cookie(
        STATE_COOKIE,
        f"{prov}:{state}",
        max_age=600,
        httponly=True,
        samesite="lax",
        path="/",
    )
    return res


@router.get("/callback/{provider}")
async def auth_callback(provider: str, request: Request, code: str = "", state: str = ""):
    prov = provider.lower()
    frontend_origin = os.getenv("FRONTEND_ORIGIN", "http://localhost:3005").rstrip("/")
    origin = str(request.base_url).rstrip("/")
    redirect_uri = f"{origin}/api/auth/callback/{prov}"

    def err_redirect(err_code: str, extra: Optional[Dict[str, str]] = None):
        params = {"auth_error": err_code, "provider": prov}
        if extra:
            params.update(extra)
        return RedirectResponse(url=f"{frontend_origin}/?{urlencode(params)}", status_code=302)

    if not code or not state:
        return err_redirect("missing_code")
    if request.cookies.get(STATE_COOKIE, "") != f"{prov}:{state}":
        return err_redirect("invalid_state")

    email = ""
    name = ""
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            if prov == "kakao":
                form = {
                    "grant_type": "authorization_code",
                    "client_id": os.getenv("KAKAO_CLIENT_ID", "").strip(),
                    "redirect_uri": redirect_uri,
                    "code": code,
                }
                secret = os.getenv("KAKAO_CLIENT_SECRET", "").strip()
                if secret:
                    form["client_secret"] = secret
                tok = (await client.post("https://kauth.kakao.com/oauth/token", data=form)).json()
                if not tok.get("access_token"):
                    return err_redirect("token_failed")
                me = (
                    await client.get(
                        "https://kapi.kakao.com/v2/user/me",
                        headers={"Authorization": f"Bearer {tok['access_token']}"},
                    )
                ).json()
                email = str(me.get("kakao_account", {}).get("email", "")).strip().lower()
                name = str(
                    me.get("kakao_account", {}).get("profile", {}).get("nickname")
                    or me.get("properties", {}).get("nickname")
                    or ""
                ).strip()
            elif prov == "google":
                form = {
                    "grant_type": "authorization_code",
                    "client_id": os.getenv("GOOGLE_CLIENT_ID", "").strip(),
                    "client_secret": os.getenv("GOOGLE_CLIENT_SECRET", "").strip(),
                    "redirect_uri": redirect_uri,
                    "code": code,
                }
                tok = (await client.post("https://oauth2.googleapis.com/token", data=form)).json()
                if not tok.get("access_token"):
                    return err_redirect("token_failed")
                me = (
                    await client.get(
                        "https://openidconnect.googleapis.com/v1/userinfo",
                        headers={"Authorization": f"Bearer {tok['access_token']}"},
                    )
                ).json()
                email = str(me.get("email", "")).strip().lower()
                name = str(me.get("name", "")).strip()
            else:
                return err_redirect("unsupported_provider")

        if not email:
            return err_redirect("no_email")
        if not _is_email_allowed(email):
            return err_redirect("not_allowed", {"email": email})

        token = create_session_token(
            {
                "email": email,
                "name": name or email.split("@")[0],
                "provider": prov,
                "role": _resolve_role(email),
            }
        )
        res = RedirectResponse(url=f"{frontend_origin}/", status_code=302)
        res.set_cookie(
            SESSION_COOKIE,
            token,
            max_age=SESSION_TTL_SEC,
            httponly=True,
            samesite="lax",
            path="/",
        )
        res.delete_cookie(STATE_COOKIE, path="/")
        return res
    except Exception:
        return err_redirect("callback_error")
