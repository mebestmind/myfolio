// Cloudflare Pages Function: GET / PUT / DELETE /api/user-store
// Cloudflare Pages 바인딩에 D1 데이터베이스(변수명: DB)를 연결하면 동작합니다.
// 소셜 로그인(카카오/구글) 세션 쿠키가 있으면 user:<email>로 자동 격리되고, 미로그인 시 1인 동기화 키로 동작합니다.
import { readSessionFromRequest } from "./_auth.js";

function jsonRes(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function resolveUserId(request, env) {
  // 1. 카카오/구글 소셜 로그인 서명 세션 쿠키 우선
  const session = await readSessionFromRequest(request, env);
  if (session?.email) {
    return { ok: true, userId: `user:${session.email}` };
  }

  // 2. Cloudflare Access 인증 헤더
  const authEmail = (
    request.headers.get("cf-access-authenticated-user-email") ||
    request.headers.get("x-authenticated-user-email") ||
    ""
  )
    .trim()
    .toLowerCase();
  if (authEmail && authEmail.includes("@")) {
    return { ok: true, userId: `user:${authEmail}` };
  }

  // 2. 1인 모드: 환경변수 MYFOLIO_SYNC_TOKEN 설정 시 일치 검증
  const requiredToken = String(env?.MYFOLIO_SYNC_TOKEN || "").trim();
  const syncKey = String(request.headers.get("x-sync-key") || "").trim();
  if (requiredToken) {
    if (syncKey !== requiredToken) {
      return { ok: false, status: 401, message: "유효하지 않은 동기화 키입니다." };
    }
    return { ok: true, userId: "owner:primary" };
  }

  // 3. 사용자 지정 동기화 키(4자 이상) -> 해시 네임스페이스
  if (syncKey.length >= 4) {
    const hash = await sha256Hex(syncKey);
    return { ok: true, userId: `sync:${hash.slice(0, 24)}` };
  }

  return {
    ok: false,
    status: 401,
    message: "동기화 키(4자 이상)를 설정해 주세요.",
  };
}

async function ensureSchema(db) {
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS user_stores (
        user_id TEXT PRIMARY KEY,
        version INTEGER NOT NULL DEFAULT 1,
        payload_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS user_store_backups (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        version INTEGER NOT NULL,
        reason TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        backed_up_at TEXT NOT NULL
      )`
    ),
  ]);
}

export async function onRequestGet(context) {
  const db = context.env?.DB;
  if (!db) {
    return jsonRes(
      {
        code: "db_not_bound",
        message: "Cloudflare Pages에 D1 데이터베이스(바인딩명: DB)를 연결하면 클라우드 동기화가 활성화됩니다.",
      },
      503
    );
  }

  const auth = await resolveUserId(context.request, context.env);
  if (!auth.ok) return jsonRes({ message: auth.message }, auth.status);

  await ensureSchema(db);
  const row = await db
    .prepare("SELECT user_id, version, payload_json, updated_at FROM user_stores WHERE user_id = ?")
    .bind(auth.userId)
    .first();
  const backupRow = await db
    .prepare("SELECT COUNT(*) AS cnt FROM user_store_backups WHERE user_id = ?")
    .bind(auth.userId)
    .first();

  if (!row) {
    return jsonRes({
      exists: false,
      user_id: auth.userId,
      version: 0,
      updated_at: null,
      payload: null,
      backup_count: Number(backupRow?.cnt || 0),
    });
  }

  return jsonRes({
    exists: true,
    user_id: row.user_id,
    version: Number(row.version),
    updated_at: row.updated_at,
    payload: JSON.parse(row.payload_json),
    backup_count: Number(backupRow?.cnt || 0),
  });
}

export async function onRequestPut(context) {
  const db = context.env?.DB;
  if (!db) {
    return jsonRes({ code: "db_not_bound", message: "D1 바인딩(DB)이 설정되지 않았습니다." }, 503);
  }

  const auth = await resolveUserId(context.request, context.env);
  if (!auth.ok) return jsonRes({ message: auth.message }, auth.status);

  let body;
  try {
    body = await context.request.json();
  } catch {
    return jsonRes({ message: "올바른 JSON 요청이 아닙니다." }, 400);
  }

  const payload = body?.payload;
  if (!payload || !Array.isArray(payload.accounts) || !Array.isArray(payload.holdings)) {
    return jsonRes({ message: "올바른 포트폴리오 데이터 형식이 아닙니다." }, 400);
  }

  await ensureSchema(db);
  const now = new Date().toISOString();
  const payloadStr = JSON.stringify(payload);
  const row = await db
    .prepare("SELECT version, payload_json, updated_at FROM user_stores WHERE user_id = ?")
    .bind(auth.userId)
    .first();

  let nextVersion = 1;
  if (row) {
    const currentVersion = Number(row.version);
    if (
      body.base_version !== undefined &&
      body.base_version !== null &&
      Number(body.base_version) !== currentVersion &&
      !body.force
    ) {
      return jsonRes(
        {
          code: "version_conflict",
          message: "다른 기기에서 먼저 저장된 최신 버전이 있습니다.",
          server_version: currentVersion,
          server_updated_at: row.updated_at,
          server_payload: JSON.parse(row.payload_json),
        },
        409
      );
    }
    nextVersion = currentVersion + 1;
    await db
      .prepare("UPDATE user_stores SET version = ?, payload_json = ?, updated_at = ? WHERE user_id = ?")
      .bind(nextVersion, payloadStr, now, auth.userId)
      .run();
  } else {
    await db
      .prepare(
        "INSERT INTO user_stores (user_id, version, payload_json, updated_at, created_at) VALUES (?, ?, ?, ?, ?)"
      )
      .bind(auth.userId, nextVersion, payloadStr, now, now)
      .run();
  }

  return jsonRes({
    status: "saved",
    user_id: auth.userId,
    version: nextVersion,
    updated_at: now,
  });
}

export async function onRequestDelete(context) {
  const db = context.env?.DB;
  if (!db) {
    return jsonRes({ code: "db_not_bound", message: "D1 바인딩(DB)이 설정되지 않았습니다." }, 503);
  }

  const auth = await resolveUserId(context.request, context.env);
  if (!auth.ok) return jsonRes({ message: auth.message }, auth.status);

  await ensureSchema(db);
  const now = new Date().toISOString();
  const row = await db
    .prepare("SELECT version, payload_json FROM user_stores WHERE user_id = ?")
    .bind(auth.userId)
    .first();

  if (!row) {
    return jsonRes({ status: "reset", user_id: auth.userId, backed_up_version: 0 });
  }

  await db.batch([
    db
      .prepare(
        "INSERT INTO user_store_backups (user_id, version, reason, payload_json, backed_up_at) VALUES (?, ?, ?, ?, ?)"
      )
      .bind(auth.userId, Number(row.version), "reset", row.payload_json, now),
    db.prepare("DELETE FROM user_stores WHERE user_id = ?").bind(auth.userId),
  ]);

  return jsonRes({
    status: "reset",
    user_id: auth.userId,
    backed_up_version: Number(row.version),
    backed_up_at: now,
  });
}
