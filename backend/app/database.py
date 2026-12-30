import sqlite3
from pathlib import Path
from contextlib import contextmanager

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "portfolio.db"


def init_db() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS user_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS accounts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                broker TEXT NOT NULL,
                category TEXT NOT NULL,      -- 직투, 해외주식, 연금저축, IRP, ISA
                owner TEXT NOT NULL DEFAULT '본인',  -- 본인, 배우자, 자녀
                cash_krw REAL NOT NULL DEFAULT 0,
                cash_usd REAL NOT NULL DEFAULT 0,
                memo TEXT DEFAULT '',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS holdings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                account_id INTEGER NOT NULL,
                ticker TEXT NOT NULL,        -- 예: 005930.KS, NVDA, 360750.KS
                name TEXT NOT NULL,
                market TEXT NOT NULL,        -- KR, US
                asset_type TEXT NOT NULL DEFAULT 'STOCK', -- STOCK, ETF
                sector TEXT DEFAULT '기타',
                quantity REAL NOT NULL,
                avg_price REAL NOT NULL,
                currency TEXT NOT NULL DEFAULT 'KRW', -- KRW, USD
                dividend_yield REAL DEFAULT 0.0,      -- 연 배당률 (%)
                dividend_months TEXT DEFAULT '3,6,9,12', -- 배당 지급월 (콤마 구분)
                memo TEXT DEFAULT '',
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS other_assets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                category TEXT NOT NULL,      -- REAL_ESTATE, CASH, LOAN, GOLD
                name TEXT NOT NULL,
                amount_krw REAL NOT NULL,    -- 대출은 양수로 저장하고 계산 시 차감
                subtitle TEXT DEFAULT '',
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS strategy_portfolios (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                kind TEXT NOT NULL,          -- GROWTH, DIVIDEND, SHORT
                description TEXT DEFAULT '',
                risk_profile TEXT DEFAULT '공격형',
                benchmark_ticker TEXT DEFAULT '^KS11',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS strategy_targets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                portfolio_id INTEGER NOT NULL,
                group_name TEXT NOT NULL,
                ticker TEXT NOT NULL,
                name TEXT NOT NULL,
                market TEXT NOT NULL DEFAULT 'KR',
                target_weight REAL NOT NULL,
                entry_price REAL DEFAULT 0,
                dividend_yield REAL DEFAULT 0,
                dividend_months TEXT DEFAULT '1,2,3,4,5,6,7,8,9,10,11,12',
                thesis TEXT DEFAULT '',
                FOREIGN KEY (portfolio_id) REFERENCES strategy_portfolios(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS insight_notes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                category TEXT NOT NULL DEFAULT '메모', -- 메모, 영상, 위클리, 리서치
                title TEXT NOT NULL,
                content TEXT NOT NULL,
                source TEXT DEFAULT '',
                source_url TEXT DEFAULT '',
                tags TEXT DEFAULT '',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS price_cache (
                ticker TEXT PRIMARY KEY,
                price REAL NOT NULL,
                prev_close REAL NOT NULL,
                change_pct REAL NOT NULL,
                currency TEXT NOT NULL,
                dividend_yield REAL DEFAULT 0,
                updated_at TEXT NOT NULL
            );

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
            """
        )


@contextmanager
def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()
