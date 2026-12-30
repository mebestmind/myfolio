-- Cloudflare D1 마이그레이션: 마이폴리오 사용자 클라우드 동기화 저장소
-- 적용 명령: npx wrangler d1 execute <DB_NAME> --file=functions/migrations/0001_user_stores.sql

CREATE TABLE IF NOT EXISTS user_stores (
  user_id TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_store_backups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  reason TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  backed_up_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_store_backups_user_id
  ON user_store_backups(user_id, backed_up_at DESC);
