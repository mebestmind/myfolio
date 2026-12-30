import hashlib
import json
import os
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from ..database import get_conn
from .auth import read_session_from_request

router = APIRouter(prefix="/api/user-store", tags=["user-store"])


class UserStorePutRequest(BaseModel):
    payload: Dict[str, Any]
    base_version: Optional[int] = None
    force: bool = False


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _resolve_user_id(request: Request, x_sync_key: Optional[str]) -> str:
    """
    소셜 로그인(카카오/구글) 세션 쿠키가 있으면 user:<email>로 자동 격리되고,
    미로그인 시에는 1인 동기화 키(X-Sync-Key) 또는 로컬 기본 소유자로 동작합니다.
    """
    # 0. 카카오/구글 소셜 로그인 세션 쿠키 우선
    session = read_session_from_request(request)
    if session and session.get("email"):
        return f"user:{session['email']}"

    # 1. 향후 Cloudflare Access 또는 인증 게이트가 주입한 이메일 헤더 우선
    auth_email = (
        request.headers.get("cf-access-authenticated-user-email")
        or request.headers.get("x-authenticated-user-email")
        or ""
    ).strip().lower()
    if auth_email and "@" in auth_email:
        return f"user:{auth_email}"

    # 2. 1인 개인 모드: 서버에 MYFOLIO_SYNC_TOKEN이 설정된 경우 검증
    required_token = os.getenv("MYFOLIO_SYNC_TOKEN", "").strip()
    sync_key = (x_sync_key or "").strip()
    if required_token:
        if sync_key != required_token:
            raise HTTPException(status_code=401, detail="유효하지 않은 동기화 키입니다.")
        return "owner:primary"

    # 3. 동기화 키가 제공되면 키의 SHA-256 해시를 네임스페이스로 사용 (PC↔폰 공유)
    if len(sync_key) >= 4:
        digest = hashlib.sha256(sync_key.encode("utf-8")).hexdigest()[:24]
        return f"sync:{digest}"

    # 4. 로컬 개발 기본 소유자
    return "owner:local"


@router.get("")
def get_user_store(request: Request, x_sync_key: Optional[str] = Header(default=None)):
    user_id = _resolve_user_id(request, x_sync_key)
    with get_conn() as conn:
        row = conn.execute(
            "SELECT user_id, version, payload_json, updated_at FROM user_stores WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        backup_cnt = conn.execute(
            "SELECT COUNT(*) AS cnt FROM user_store_backups WHERE user_id = ?",
            (user_id,),
        ).fetchone()["cnt"]

    if not row:
        return {
            "exists": False,
            "user_id": user_id,
            "version": 0,
            "updated_at": None,
            "payload": None,
            "backup_count": backup_cnt,
        }

    return {
        "exists": True,
        "user_id": row["user_id"],
        "version": row["version"],
        "updated_at": row["updated_at"],
        "payload": json.loads(row["payload_json"]),
        "backup_count": backup_cnt,
    }


@router.put("")
def put_user_store(
    body: UserStorePutRequest,
    request: Request,
    x_sync_key: Optional[str] = Header(default=None),
):
    user_id = _resolve_user_id(request, x_sync_key)
    payload = body.payload
    if not isinstance(payload.get("accounts"), list) or not isinstance(payload.get("holdings"), list):
        raise HTTPException(status_code=400, detail="올바른 포트폴리오 데이터 형식이 아닙니다.")

    now = _now_iso()
    payload_str = json.dumps(payload, ensure_ascii=False)

    with get_conn() as conn:
        row = conn.execute(
            "SELECT version, payload_json, updated_at FROM user_stores WHERE user_id = ?",
            (user_id,),
        ).fetchone()

        if row:
            current_version = int(row["version"])
            if (
                body.base_version is not None
                and body.base_version != current_version
                and not body.force
            ):
                return JSONResponse(
                    status_code=409,
                    content={
                        "code": "version_conflict",
                        "message": "다른 기기에서 먼저 저장된 최신 버전이 있습니다.",
                        "server_version": current_version,
                        "server_updated_at": row["updated_at"],
                        "server_payload": json.loads(row["payload_json"]),
                    },
                )

            next_version = current_version + 1
            conn.execute(
                "UPDATE user_stores SET version = ?, payload_json = ?, updated_at = ? WHERE user_id = ?",
                (next_version, payload_str, now, user_id),
            )
        else:
            next_version = 1
            conn.execute(
                "INSERT INTO user_stores (user_id, version, payload_json, updated_at, created_at) VALUES (?, ?, ?, ?, ?)",
                (user_id, next_version, payload_str, now, now),
            )

    return {
        "status": "saved",
        "user_id": user_id,
        "version": next_version,
        "updated_at": now,
    }


@router.delete("")
def delete_user_store(request: Request, x_sync_key: Optional[str] = Header(default=None)):
    """삭제 전 기존 레코드 전체를 user_store_backups 테이블에 자동 백업 후 초기화"""
    user_id = _resolve_user_id(request, x_sync_key)
    now = _now_iso()

    with get_conn() as conn:
        row = conn.execute(
            "SELECT version, payload_json FROM user_stores WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        if not row:
            return {"status": "reset", "user_id": user_id, "backed_up_version": 0}

        conn.execute(
            "INSERT INTO user_store_backups (user_id, version, reason, payload_json, backed_up_at) VALUES (?, ?, ?, ?, ?)",
            (user_id, row["version"], "reset", row["payload_json"], now),
        )
        conn.execute("DELETE FROM user_stores WHERE user_id = ?", (user_id,))

    return {
        "status": "reset",
        "user_id": user_id,
        "backed_up_version": int(row["version"]),
        "backed_up_at": now,
    }
