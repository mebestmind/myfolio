from .database import get_conn


def seed_if_empty() -> None:
    with get_conn() as conn:
        count = conn.execute("SELECT COUNT(*) FROM accounts").fetchone()[0]
        if count > 0:
            return

        # 기본 설정
        settings = [
            ("user_name", "투자자"),
            ("current_age", "45"),
            ("target_age", "55"),
            ("annual_saving_krw", "18000000"),
            ("expected_return_pct", "6.0"),
        ]
        conn.executemany(
            "INSERT OR IGNORE INTO user_settings (key, value) VALUES (?, ?)", settings
        )

        # 미래에셋증권 & 메리츠증권 샘플 계좌
        accounts = [
            ("메리츠 직투", "메리츠증권", "직투", "본인", 3500000, 0, "Super365 국내주식 계좌"),
            ("메리츠 해외주식", "메리츠증권", "해외주식", "본인", 0, 1200, "Super365 미국주식 계좌"),
            ("미래에셋 연금저축", "미래에셋증권", "연금저축", "본인", 2400000, 0, "세액공제·배당 ETF 중심"),
            ("미래에셋 ISA", "미래에셋증권", "ISA", "본인", 1100000, 0, "중개형 ISA 절세 계좌"),
            ("미래에셋 IRP", "미래에셋증권", "IRP", "본인", 1800000, 0, "퇴직연금 안전자산 30% 포함"),
        ]
        conn.executemany(
            """
            INSERT INTO accounts (name, broker, category, owner, cash_krw, cash_usd, memo)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            accounts,
        )

        acc_rows = conn.execute("SELECT id, name FROM accounts").fetchall()
        acc_map = {r["name"]: r["id"] for r in acc_rows}

        # 샘플 보유 종목 (사용자가 바로 수정/삭제하거나 OCR로 덮어쓸 수 있음)
        holdings = [
            # 메리츠 직투
            (acc_map["메리츠 직투"], "005930.KS", "삼성전자", "KR", "STOCK", "반도체", 250, 74500, "KRW", 2.1, "4,5,8,11", "장기 보유"),
            (acc_map["메리츠 직투"], "000660.KS", "SK하이닉스", "KR", "STOCK", "반도체", 60, 198000, "KRW", 0.8, "4,5,8,11", "HBM 핵심"),
            (acc_map["메리츠 직투"], "009150.KS", "삼성전기", "KR", "STOCK", "IT부품", 45, 148000, "KRW", 1.1, "4", "AI 서버 MLCC"),
            # 메리츠 해외주식
            (acc_map["메리츠 해외주식"], "NVDA", "엔비디아", "US", "STOCK", "AI/반도체", 85, 134.5, "USD", 0.03, "3,6,9,12", "AI GPU 1위"),
            (acc_map["메리츠 해외주식"], "SCHD", "Schwab US Dividend", "US", "ETF", "배당ETF", 180, 27.8, "USD", 3.5, "3,6,9,12", "미국 배당성장"),
            (acc_map["메리츠 해외주식"], "AGNC", "AGNC Investment", "US", "STOCK", "리츠/배당", 450, 9.8, "USD", 14.5, "1,2,3,4,5,6,7,8,9,10,11,12", "월배당 리츠"),
            # 미래에셋 연금저축
            (acc_map["미래에셋 연금저축"], "360750.KS", "TIGER 미국S&P500", "KR", "ETF", "미국지수", 1400, 19200, "KRW", 1.2, "1,4,7,10", "연금 코어"),
            (acc_map["미래에셋 연금저축"], "133690.KS", "TIGER 미국나스닥100", "KR", "ETF", "미국지수", 220, 118000, "KRW", 0.6, "1,4,7,10", "나스닥 성장"),
            (acc_map["미래에셋 연금저축"], "441680.KS", "TIGER 미국배당다우존스", "KR", "ETF", "배당ETF", 1600, 11900, "KRW", 3.6, "1,2,3,4,5,6,7,8,9,10,11,12", "월배당"),
            # 미래에셋 ISA
            (acc_map["미래에셋 ISA"], "472150.KS", "TIGER 배당커버드콜액티브", "KR", "ETF", "배당ETF", 1100, 12800, "KRW", 9.8, "1,2,3,4,5,6,7,8,9,10,11,12", "ISA 비과세 배당"),
            (acc_map["미래에셋 ISA"], "069500.KS", "KODEX 200", "KR", "ETF", "국내지수", 300, 34500, "KRW", 2.0, "1,4,7,10", "국내 지수"),
            # 미래에셋 IRP
            (acc_map["미래에셋 IRP"], "360750.KS", "TIGER 미국S&P500", "KR", "ETF", "미국지수", 650, 19500, "KRW", 1.2, "1,4,7,10", "IRP 위험자산"),
            (acc_map["미래에셋 IRP"], "488770.KS", "KODEX 머니마켓액티브", "KR", "ETF", "채권/MMF", 90, 101200, "KRW", 3.1, "1,2,3,4,5,6,7,8,9,10,11,12", "IRP 안전자산 30%"),
        ]
        conn.executemany(
            """
            INSERT INTO holdings (
                account_id, ticker, name, market, asset_type, sector,
                quantity, avg_price, currency, dividend_yield, dividend_months, memo
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            holdings,
        )

        # 기타 자산 (부동산, 예금, 대출)
        other_assets = [
            ("REAL_ESTATE", "사는 집", 70000000, "자가 / 보증금 기준 (수정 가능)"),
            ("CASH", "비상금 예금", 15000000, "파킹통장·예금"),
            ("LOAN", "신용/주담대 대출", 35000000, "갚을 것"),
        ]
        conn.executemany(
            "INSERT INTO other_assets (category, name, amount_krw, subtitle) VALUES (?, ?, ?, ?)",
            other_assets,
        )

        # 전략 포트폴리오 2종 (장기성장 + 현금배당)
        conn.execute(
            """
            INSERT INTO strategy_portfolios (name, kind, description, risk_profile, benchmark_ticker)
            VALUES ('장기성장', 'GROWTH', 'AI 밸류체인·미국지수 중심 · 공격·중립·안정 비중 관리', '공격형', '^KS11')
            """
        )
        growth_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]

        growth_targets = [
            (growth_id, "AI 반도체", "NVDA", "엔비디아", "US", 25.0, 130.0, 0.03, "3,6,9,12", "AI GPU 1위, 데이터센터 핵심"),
            (growth_id, "국내 메모리", "000660.KS", "SK하이닉스", "KR", 20.0, 185000.0, 0.8, "4,5,8,11", "HBM 글로벌 1위"),
            (growth_id, "국내 메모리", "005930.KS", "삼성전자", "KR", 15.0, 65000.0, 2.1, "4,5,8,11", "메모리·파운드리 밸류에이션 매력"),
            (growth_id, "미국 지수", "360750.KS", "TIGER 미국S&P500", "KR", 25.0, 19000.0, 1.2, "1,4,7,10", "장기 우상향 코어"),
            (growth_id, "미국 지수", "133690.KS", "TIGER 미국나스닥100", "KR", 15.0, 115000.0, 0.6, "1,4,7,10", "빅테크 성장 집중"),
        ]
        conn.executemany(
            """
            INSERT INTO strategy_targets (
                portfolio_id, group_name, ticker, name, market,
                target_weight, entry_price, dividend_yield, dividend_months, thesis
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            growth_targets,
        )

        conn.execute(
            """
            INSERT INTO strategy_portfolios (name, kind, description, risk_profile, benchmark_ticker)
            VALUES ('현금배당', 'DIVIDEND', '매달 현금흐름이 들어오는 월배당 포트폴리오', '월 현금흐름', '^KS11')
            """
        )
        div_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]

        div_targets = [
            (div_id, "월배당 리츠", "AGNC", "AGNC Investment", "US", 33.4, 9.8, 14.5, "1,2,3,4,5,6,7,8,9,10,11,12", "미국 월배당 모기지 리츠"),
            (div_id, "국내 월배당 ETF", "472150.KS", "TIGER 배당커버드콜액티브", "KR", 33.3, 12800.0, 9.8, "1,2,3,4,5,6,7,8,9,10,11,12", "ISA 절세 계좌 고배당 월배당"),
            (div_id, "미국 배당 ETF", "441680.KS", "TIGER 미국배당다우존스", "KR", 33.3, 11900.0, 3.6, "1,2,3,4,5,6,7,8,9,10,11,12", "연금저축 안정적 배당성장"),
        ]
        conn.executemany(
            """
            INSERT INTO strategy_targets (
                portfolio_id, group_name, ticker, name, market,
                target_weight, entry_price, dividend_yield, dividend_months, thesis
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            div_targets,
        )

        # 샘플 투자 노트
        notes = [
            (
                "위클리",
                "내 포트폴리오 점검 원칙 (물렸을 때 대응 기준)",
                "1) 손실 종목을 감정적으로 추가매수하지 않고, 비중 상한선(종목당 20%)을 먼저 확인한다.\n2) 배당주/지수 ETF로 현금흐름을 만들며 버틸 체력을 확보한다.\n3) 미래에셋 연금·ISA 계좌는 매월 적립식 리밸런싱 유지.",
                "내 투자 원칙",
                "",
                "원칙,리밸런싱,멘탈관리",
            ),
            (
                "메모",
                "미래에셋·메리츠 계좌 잔고 업데이트 방법",
                "매매가 있는 날 '내 자산 > 자산 수정 > 증권사 앱 캡처로 업데이트'에서 M-STOCK 또는 메리츠 잔고 화면을 올리면 종목·수량·평단가가 자동 반영됩니다.",
                "사용 가이드",
                "",
                "OCR,미래에셋,메리츠",
            ),
        ]
        conn.executemany(
            """
            INSERT INTO insight_notes (category, title, content, source, source_url, tags)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            notes,
        )
