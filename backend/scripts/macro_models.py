"""
공개 거시·시장 데이터 기반 매크로 맵 / 지표충격 / 시장충격 산출 엔진
- 데이터 원천:
  * FRED 공개 CSV (API 키 불필요): WALCL, NFCI, DGS10, DGS2, BAMLC0A0CM, BAMLH0A0HYM2,
    CP, GDPDEF, DFII10, DFEDTARL, DFEDTARU, EFFR, EPUTRADE, USEPUINDXM
  * Yahoo Finance 시계열: ^GSPC, ^IXIC, ^NDX, ^SOX, CL=F, HG=F, ^VIX, KRW=X
- 순수 Python 표준 라이브러리 + httpx만 사용 (외부 수치 라이브러리 의존성 없음)
"""

from __future__ import annotations

import concurrent.futures
import math
from datetime import datetime, date
from typing import Any, Dict, List, Optional, Tuple

import httpx

YAHOO_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
}

FRED_SERIES = [
    "WALCL",
    "NFCI",
    "DGS10",
    "DGS2",
    "BAMLC0A0CM",
    "BAMLH0A0HYM2",
    "CP",
    "GDPDEF",
    "DFII10",
    "DFEDTARL",
    "DFEDTARU",
    "EFFR",
    "EPUTRADE",
    "USEPUINDXM",
]

YAHOO_MONTHLY_TICKERS = ["^GSPC", "^IXIC", "^NDX", "^SOX", "CL=F", "HG=F", "^VIX", "KRW=X"]
YAHOO_DAILY_TICKERS = ["^GSPC", "^SOX", "^IXIC", "^NDX"]
OVERNIGHT_SPECS = [
    ("ES=F", "S&P500 선물", "CME"),
    ("NQ=F", "나스닥100 선물", "CME"),
    ("KRW=X", "원/달러 환율", "FX"),
]

# 2026~2027 주요 FOMC 정례회의 예정일 (발표일 기준)
FOMC_DATES = [
    "2026-01-28", "2026-03-18", "2026-04-29", "2026-06-17",
    "2026-07-29", "2026-09-16", "2026-10-28", "2026-12-09",
    "2027-01-27", "2027-03-17", "2027-04-28", "2027-06-09",
    "2027-07-28", "2027-09-22", "2027-11-03", "2027-12-15",
]


def _fetch_fred_csv(series_id: str, start: str = "2005-01-01") -> List[Tuple[str, float]]:
    url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series_id}&cosd={start}"
    try:
        r = httpx.get(url, timeout=10.0, follow_redirects=True)
        if r.status_code != 200:
            return []
        rows: List[Tuple[str, float]] = []
        for line in r.text.splitlines()[1:]:
            parts = line.split(",")
            if len(parts) < 2:
                continue
            d_str, v_str = parts[0].strip(), parts[1].strip()
            if not v_str or v_str == ".":
                continue
            try:
                rows.append((d_str, float(v_str)))
            except ValueError:
                continue
        return rows
    except Exception:
        return []


def _fetch_yahoo_series(ticker: str, range_str: str, interval: str) -> List[Tuple[str, float]]:
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{ticker}?range={range_str}&interval={interval}"
    try:
        r = httpx.get(url, headers=YAHOO_HEADERS, timeout=10.0, follow_redirects=True)
        if r.status_code != 200:
            return []
        data = r.json()
        res = ((data.get("chart") or {}).get("result") or [None])[0]
        if not res:
            return []
        ts_list = res.get("timestamp") or []
        closes = (((res.get("indicators") or {}).get("quote") or [{}])[0].get("close") or [])
        rows: List[Tuple[str, float]] = []
        for ts, val in zip(ts_list, closes):
            if val is None or not isinstance(val, (int, float)) or val <= 0:
                continue
            dt = datetime.utcfromtimestamp(ts).strftime("%Y-%m-%d")
            rows.append((dt, float(val)))
        return rows
    except Exception:
        return []


def _to_monthly(rows: List[Tuple[str, float]]) -> Dict[str, float]:
    out: Dict[str, float] = {}
    for d_str, val in rows:
        ym = d_str[:7]
        out[ym] = val
    return out


def _forward_fill_monthly(monthly: Dict[str, float], target_months: List[str], max_lag: int = 4) -> Dict[str, float]:
    if not monthly:
        return {}
    sorted_keys = sorted(monthly.keys())
    out: Dict[str, float] = {}
    for ym in target_months:
        if ym in monthly:
            out[ym] = monthly[ym]
            continue
        # find latest key <= ym within max_lag months
        best = None
        for k in sorted_keys:
            if k <= ym:
                best = k
            else:
                break
        if best is not None:
            y1, m1 = int(ym[:4]), int(ym[5:7])
            y0, m0 = int(best[:4]), int(best[5:7])
            diff = (y1 - y0) * 12 + (m1 - m0)
            if 0 <= diff <= max_lag:
                out[ym] = monthly[best]
    return out


def _ym_to_years(ym: str) -> float:
    return (int(ym[:4]) - 2005) + (int(ym[5:7]) - 1) / 12.0


def _fmt_short_ym(ym: str) -> str:
    return f"{ym[2:4]}.{ym[5:7]} 기준"


def _fmt_kr_ym(ym: str) -> str:
    return f"{ym[:4]}년 {int(ym[5:7])}월 기준"


def _solve_linear(A: List[List[float]], b: List[float]) -> Optional[List[float]]:
    """Gaussian elimination with partial pivoting."""
    n = len(b)
    M = [row[:] + [b[i]] for i, row in enumerate(A)]
    for col in range(n):
        pivot = max(range(col, n), key=lambda r: abs(M[r][col]))
        if abs(M[pivot][col]) < 1e-12:
            return None
        M[col], M[pivot] = M[pivot], M[col]
        div = M[col][col]
        for j in range(col, n + 1):
            M[col][j] /= div
        for r in range(n):
            if r != col:
                factor = M[r][col]
                for j in range(col, n + 1):
                    M[r][j] -= factor * M[col][j]
    return [M[i][n] for i in range(n)]


def _ols_fit(X: List[List[float]], y: List[float]) -> Optional[Tuple[List[float], List[float], float]]:
    """OLS regression returning (beta, residuals, residual_std)."""
    n = len(y)
    if n < 24:
        return None
    p = len(X[0])
    XtX = [[0.0] * p for _ in range(p)]
    Xty = [0.0] * p
    for row, yi in zip(X, y):
        for i in range(p):
            Xty[i] += row[i] * yi
            for j in range(p):
                XtX[i][j] += row[i] * row[j]
    # slight ridge regularization on non-intercept terms for numerical stability
    for i in range(1, p):
        XtX[i][i] += 1e-6
    beta = _solve_linear(XtX, Xty)
    if beta is None:
        return None
    resids = []
    for row, yi in zip(X, y):
        pred = sum(bi * xi for bi, xi in zip(beta, row))
        resids.append(yi - pred)
    mean_r = sum(resids) / n
    var = sum((r - mean_r) ** 2 for r in resids) / max(1, n - p)
    std = math.sqrt(var) if var > 0 else 1e-6
    return beta, resids, std


def _percentile(vals: List[float], pct: float) -> float:
    if not vals:
        return 0.0
    s = sorted(vals)
    idx = (len(s) - 1) * (pct / 100.0)
    lo = int(math.floor(idx))
    hi = min(len(s) - 1, lo + 1)
    frac = idx - lo
    return s[lo] * (1.0 - frac) + s[hi] * frac


def _mean_reversion_t(resids: List[float]) -> Tuple[float, str]:
    """잔차 시계열의 1차 차분 회귀 Δr_t = a + b*r_{t-1} 로 균형 복귀 t-통계량 산출."""
    n = len(resids) - 1
    if n < 20:
        return 0.0, "보통"
    xs = resids[:-1]
    ys = [resids[i + 1] - resids[i] for i in range(n)]
    mx = sum(xs) / n
    my = sum(ys) / n
    sxx = sum((x - mx) ** 2 for x in xs)
    if sxx < 1e-12:
        return 0.0, "보통"
    b = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sxx
    a = my - b * mx
    sse = sum((y - (a + b * x)) ** 2 for x, y in zip(xs, ys))
    se_b = math.sqrt((sse / max(1, n - 2)) / sxx) if sse > 0 else 1e-6
    t_val = b / se_b if se_b > 0 else 0.0
    label = "뚜렷" if t_val <= -2.8 else ("보통" if t_val <= -2.0 else "약함")
    return round(t_val, 2), label


def _build_model_series(
    ms: List[str],
    idx_monthly: Dict[str, float],
    resids: List[float],
    sd: float,
) -> Tuple[List[Dict[str, Any]], str]:
    series: List[Dict[str, Any]] = []
    for m, r in zip(ms, resids):
        act = idx_monthly[m]
        y_hat = math.log(act) - r
        fair = math.exp(y_hat)
        sigma = r / sd if sd > 0 else 0.0
        series.append({
            "ym": m,
            "actual": round(act),
            "fair": round(fair),
            "p1": round(math.exp(y_hat + sd)),
            "m1": round(math.exp(y_hat - sd)),
            "p2": round(math.exp(y_hat + 2.0 * sd)),
            "m2": round(math.exp(y_hat - 2.0 * sd)),
            "sigma": round(sigma, 2),
        })
    recent = series[-4:]
    trail = " → ".join(
        f"{int(pt['ym'][5:7])}월 {pt['sigma']:+.2f}" for pt in recent
    )
    return series, trail


def _sigma_bucket(sigma: float) -> Tuple[int, str]:
    if sigma <= -2.0:
        return 0, "크게 쌈"
    if sigma <= -1.0:
        return 1, "쌈"
    if sigma < 1.0:
        return 2, "중립"
    if sigma < 2.0:
        return 3, "비쌈"
    return 4, "크게 비쌈"


def _build_index_macro_map(
    key: str,
    label: str,
    idx_monthly: Dict[str, float],
    walcl_m: Dict[str, float],
    nfci_m: Dict[str, float],
    dgs10_m: Dict[str, float],
    ig_spread_m: Dict[str, float],
    cp_m: Dict[str, float],
    gdpdef_m: Dict[str, float],
) -> Optional[Dict[str, Any]]:
    months = sorted(idx_monthly.keys())
    if len(months) < 36:
        return None
    latest_ym = months[-1]
    actual_val = idx_monthly[latest_ym]

    walcl_ff = _forward_fill_monthly(walcl_m, months, max_lag=2)
    nfci_ff = _forward_fill_monthly(nfci_m, months, max_lag=2)
    dgs10_ff = _forward_fill_monthly(dgs10_m, months, max_lag=2)
    ig_ff = _forward_fill_monthly(ig_spread_m, months, max_lag=2)

    # Real corporate profits (quarterly)
    real_cp_raw: Dict[str, float] = {}
    for ym, cp_v in cp_m.items():
        if ym in gdpdef_m and gdpdef_m[ym] > 0 and cp_v > 0:
            real_cp_raw[ym] = cp_v / gdpdef_m[ym] * 100.0
    real_cp_latest_ym = sorted(real_cp_raw.keys())[-1] if real_cp_raw else latest_ym
    real_cp_ff = _forward_fill_monthly(real_cp_raw, months, max_lag=6)

    models_out: List[Dict[str, Any]] = []

    # 1. 유동성 모형: log(idx) ~ 1 + t + log(WALCL) + NFCI
    liq_ms = [m for m in months if m in walcl_ff and m in nfci_ff and walcl_ff[m] > 0]
    liq_fit = _ols_fit(
        [[1.0, _ym_to_years(m), math.log(walcl_ff[m]), nfci_ff[m]] for m in liq_ms],
        [math.log(idx_monthly[m]) for m in liq_ms],
    )
    if liq_fit:
        beta, resids, sd = liq_fit
        m_last = liq_ms[-1]
        x_last = [1.0, _ym_to_years(m_last), math.log(walcl_ff[m_last]), nfci_ff[m_last]]
        y_hat = sum(b * x for b, x in zip(beta, x_last))
        fair = math.exp(y_hat)
        act = idx_monthly[m_last]
        sigma = (math.log(act) - y_hat) / sd
        diff_pct = (act / fair - 1.0) * 100.0
        t_val, t_lbl = _mean_reversion_t(resids)
        series, trail = _build_model_series(liq_ms, idx_monthly, resids, sd)
        walcl_sens = beta[2]
        nfci_sens = (math.exp(beta[3]) - 1.0) * 100.0
        models_out.append({
            "key": "liquidity",
            "short": "유",
            "name": "유동성",
            "subtitle": "연준자산·금융여건",
            "sigma": round(sigma, 2),
            "bucket": _sigma_bucket(sigma)[0],
            "fair_value": round(fair),
            "diff_pct": round(diff_pct, 1),
            "as_of": _fmt_short_ym(m_last),
            "sensitivity_line": f"연준자산 +1%→{walcl_sens:+.1f}% · 금융여건지수(NFCI) +1p→{nfci_sens:+.1f}% · 균형 복귀 t {t_val:.2f}({t_lbl})",
            "recent_trail": trail,
            "series": series,
        })

    # 2. 금리 모형: log(idx) ~ 1 + t + DGS10 + BAMLC0A0CM
    rate_ms = [m for m in months if m in dgs10_ff and m in ig_ff]
    rate_fit = _ols_fit(
        [[1.0, _ym_to_years(m), dgs10_ff[m], ig_ff[m]] for m in rate_ms],
        [math.log(idx_monthly[m]) for m in rate_ms],
    )
    if rate_fit:
        beta, resids, sd = rate_fit
        m_last = rate_ms[-1]
        x_last = [1.0, _ym_to_years(m_last), dgs10_ff[m_last], ig_ff[m_last]]
        y_hat = sum(b * x for b, x in zip(beta, x_last))
        fair = math.exp(y_hat)
        act = idx_monthly[m_last]
        sigma = (math.log(act) - y_hat) / sd
        diff_pct = (act / fair - 1.0) * 100.0
        t_val, t_lbl = _mean_reversion_t(resids)
        series, trail = _build_model_series(rate_ms, idx_monthly, resids, sd)
        dgs10_sens = (math.exp(beta[2]) - 1.0) * 100.0
        ig_sens = (math.exp(beta[3]) - 1.0) * 100.0
        models_out.append({
            "key": "rate",
            "short": "금",
            "name": "금리",
            "subtitle": "10년물·회사채 스프레드",
            "sigma": round(sigma, 2),
            "bucket": _sigma_bucket(sigma)[0],
            "fair_value": round(fair),
            "diff_pct": round(diff_pct, 1),
            "as_of": _fmt_short_ym(m_last),
            "sensitivity_line": f"회사채 스프레드 +1%p→{ig_sens:+.1f}% · 미국채 10년 +1%p→{dgs10_sens:+.1f}% · 균형 복귀 t {t_val:.2f}({t_lbl})",
            "recent_trail": trail,
            "series": series,
        })

    # 3. 이익 모형: log(idx) ~ 1 + t + log(real_cp)
    earn_ms = [m for m in months if m in real_cp_ff and real_cp_ff[m] > 0]
    earn_fit = _ols_fit(
        [[1.0, _ym_to_years(m), math.log(real_cp_ff[m])] for m in earn_ms],
        [math.log(idx_monthly[m]) for m in earn_ms],
    )
    if earn_fit:
        beta, resids, sd = earn_fit
        m_last = earn_ms[-1]
        x_last = [1.0, _ym_to_years(m_last), math.log(real_cp_ff[m_last])]
        y_hat = sum(b * x for b, x in zip(beta, x_last))
        fair = math.exp(y_hat)
        act = idx_monthly[m_last]
        sigma = (math.log(act) - y_hat) / sd
        diff_pct = (act / fair - 1.0) * 100.0
        t_val, t_lbl = _mean_reversion_t(resids)
        series, trail = _build_model_series(earn_ms, idx_monthly, resids, sd)
        cp_sens = beta[2]
        models_out.append({
            "key": "earnings",
            "short": "이",
            "name": "이익",
            "subtitle": "실질 기업이익(분기)",
            "sigma": round(sigma, 2),
            "bucket": _sigma_bucket(sigma)[0],
            "fair_value": round(fair),
            "diff_pct": round(diff_pct, 1),
            "as_of": _fmt_short_ym(real_cp_latest_ym),
            "sensitivity_line": f"실질 기업이익 +1%→{cp_sens:+.1f}% · 분기 실적 추세 반영 · 균형 복귀 t {t_val:.2f}({t_lbl})",
            "recent_trail": trail,
            "series": series,
        })

    if not models_out:
        return None

    avg_sigma = round(sum(m["sigma"] for m in models_out) / len(models_out), 2)
    bucket_idx, bucket_label = _sigma_bucket(avg_sigma)
    fairs = [m["fair_value"] for m in models_out]
    min_fair, max_fair = min(fairs), max(fairs)
    cheapest = min(models_out, key=lambda m: m["sigma"])
    priciest = max(models_out, key=lambda m: m["sigma"])

    all_neutral = all(abs(m["sigma"]) < 1.0 for m in models_out)
    if all_neutral:
        tone = "다만 이 정도 차이는 평소에도 흔해서(세 모형 모두 ±1σ 안) 싸다·비싸다로 비중을 크게 바꿀 구간은 아니에요."
    elif avg_sigma >= 1.0:
        tone = "세 모형 평균이 +1σ를 넘어 다소 비싼 구간이에요. 추격 매수보다 분할·현금 비중 관리가 유리해요."
    elif avg_sigma <= -1.0:
        tone = "세 모형 평균이 -1σ 아래로 내려와 역사적 평균 대비 싼 구간이에요. 분할 매수 기회를 살필 만해요."
    else:
        tone = "모형 간 시각 차가 있어 단일 지표보다 금리·실적 추이를 함께 확인할 구간이에요."

    summary = (
        f"{label} {int(latest_ym[5:7])}월 기준 {round(actual_val):,}. "
        f"세 모형이 말하는 적정 수준은 {min_fair:,}~{max_fair:,}예요. "
        f"{tone} 가장 싸게 보는 건 {cheapest['name']} 모형({cheapest['sigma']:+.2f}σ), "
        f"가장 비싸게 보는 건 {priciest['name']} 모형({priciest['sigma']:+.2f}σ)이에요."
    )

    return {
        "key": key,
        "label": label,
        "as_of_label": _fmt_kr_ym(latest_ym),
        "actual": round(actual_val),
        "avg_sigma": avg_sigma,
        "bucket": bucket_idx,
        "status_label": bucket_label,
        "models": models_out,
        "summary": summary,
    }


def _compute_indicator_shocks(
    monthly_map: Dict[str, Dict[str, float]],
) -> Dict[str, Any]:
    specs = [
        ("CL=F", "WTI 유가", "$", "원자재", "유가 → 물가 → 금리"),
        ("DFII10", "실질 10년물", "%", "금리", "금리(할인율) → 주가"),
        ("HG=F", "구리", "$", "원자재", "경기 → 기업이익"),
        ("^VIX", "VIX 공포지수", "", "변동성", "위험회피 → 밸류에이션"),
        ("BAMLH0A0HYM2", "하이일드 스프레드", "%p", "신용", "신용 스프레드 → 경기"),
        ("KRW=X", "원/달러 환율", "원", "환율", "환율 → 외국인 수급"),
    ]
    items: List[Dict[str, Any]] = []
    for key, name, unit, group, path_desc in specs:
        series = monthly_map.get(key) or {}
        ms = sorted(series.keys())
        if len(ms) < 24:
            continue
        vals = [series[m] for m in ms]
        # 3-month change series over trailing 60 months
        changes = []
        for i in range(3, len(vals)):
            prev = vals[i - 3]
            if key in ("DFII10", "BAMLH0A0HYM2"):
                changes.append(vals[i] - prev)
            else:
                changes.append((vals[i] / prev - 1.0) * 100.0 if prev != 0 else 0.0)
        window = changes[-60:] if len(changes) >= 60 else changes
        mean_c = sum(window) / len(window)
        std_c = math.sqrt(sum((x - mean_c) ** 2 for x in window) / max(1, len(window) - 1)) or 1e-6
        z_now = (changes[-1] - mean_c) / std_c
        z_recent = [(c - mean_c) / std_c for c in changes[-4:-1]]

        if abs(z_now) >= 1.5:
            state = "active"
            state_label = "진행 중"
        elif any(abs(z) >= 1.5 for z in z_recent):
            state = "cooled"
            state_label = "꺼짐"
        else:
            state = "calm"
            state_label = "평온"

        cur_val = vals[-1]
        prev_3m_val = vals[-4]
        recent_slice = list(zip(ms[-6:], vals[-6:]))
        peak_ym, peak_v = max(recent_slice, key=lambda x: x[1])
        chg_3m = changes[-1]

        def _fmt_v(v: float) -> str:
            if unit == "원":
                return f"{round(v):,}원"
            if unit == "$":
                return f"${v:.2f}"
            if unit in ("%", "%p"):
                return f"{v:.2f}{unit}"
            return f"{v:.2f}"

        val_str = _fmt_v(cur_val)
        prev_str = _fmt_v(prev_3m_val)
        peak_str = _fmt_v(peak_v)
        chg_str = f"3개월 {chg_3m:+.2f}%p" if unit in ("%", "%p") else f"3개월 {chg_3m:+.1f}%"

        items.append({
            "key": key,
            "name": name,
            "group": group,
            "path": path_desc,
            "value": val_str,
            "prev_3m": prev_str,
            "peak_value": peak_str,
            "peak_ym": peak_ym.replace("-", "."),
            "change_3m": chg_str,
            "z_score": round(z_now, 2),
            "state": state,
            "state_label": state_label,
        })

    active = [x for x in items if x["state"] == "active"]
    cooled = [x for x in items if x["state"] == "cooled"]
    return {
        "active_count": len(active),
        "active_names": [x["name"] for x in active],
        "cooled_count": len(cooled),
        "items": items,
    }


def _compute_market_shocks(
    yahoo_daily: Dict[str, List[Tuple[str, float]]],
    yahoo_monthly: Dict[str, Dict[str, float]],
    fred_monthly: Dict[str, Dict[str, float]],
) -> Dict[str, Any]:
    sector_items: List[Dict[str, Any]] = []
    event_items: List[Dict[str, Any]] = []
    headline_parts: List[str] = []

    # 1. 반도체(SOX) vs S&P500
    sox_d = yahoo_daily.get("^SOX") or []
    sp_d = yahoo_daily.get("^GSPC") or []
    sox_m = yahoo_monthly.get("^SOX") or {}
    sp_m = yahoo_monthly.get("^GSPC") or {}

    if len(sox_d) >= 65 and len(sp_d) >= 65:
        sox_3m = (sox_d[-1][1] / sox_d[-64][1] - 1.0) * 100.0
        sp_3m = (sp_d[-1][1] / sp_d[-64][1] - 1.0) * 100.0
        diff_3m = sox_3m - sp_3m

        sox_1m = (sox_d[-1][1] / sox_d[-22][1] - 1.0) * 100.0
        sp_1m = (sp_d[-1][1] / sp_d[-22][1] - 1.0) * 100.0
        diff_1m = sox_1m - sp_1m
        as_of_d = sox_d[-1][0][5:].replace("-", "/")

        # Historical 3M diff distribution from monthly data since 2005
        common_ms = sorted(set(sox_m.keys()) & set(sp_m.keys()))
        hist_diffs = []
        for i in range(3, len(common_ms)):
            m0, m3 = common_ms[i - 3], common_ms[i]
            r_sox = (sox_m[m3] / sox_m[m0] - 1.0) * 100.0
            r_sp = (sp_m[m3] / sp_m[m0] - 1.0) * 100.0
            hist_diffs.append(r_sox - r_sp)
        p5 = _percentile(hist_diffs, 5)
        p15 = _percentile(hist_diffs, 15)
        p85 = _percentile(hist_diffs, 85)
        p95 = _percentile(hist_diffs, 95)

        if diff_3m <= p5 or diff_3m >= p95:
            level, badge = "alert", "튕"
            direction = "크게 약해요" if diff_3m <= p5 else "크게 강해요"
            headline_parts.append(f"반도체가 지수보다 {direction}(튕)")
        elif diff_3m <= p15 or diff_3m >= p85:
            level, badge = "warn", "주의"
            direction = "약세예요" if diff_3m <= p15 else "강세예요"
            headline_parts.append(f"반도체 상대 {direction}(주의)")
        else:
            level, badge = "calm", "평온"

        sector_items.append({
            "title": "반도체(SOX) vs S&P500",
            "level": level,
            "badge": badge,
            "main_line": f"3개월 SOX {sox_3m:+.1f}% · S&P500 {sp_3m:+.1f}% → 차이 {diff_3m:+.1f}%p",
            "sub_line_1": f"1개월 차이 {diff_1m:+.1f}%p ({as_of_d} 기준)",
            "sub_line_2": f"2005년 이후 3개월 차이 하위 5% {p5:+.1f}%p, 상위 5% {p95:+.1f}%p",
        })

    # 2. 관세·무역정책 불확실성 (EPUTRADE)
    trade_m = fred_monthly.get("EPUTRADE") or {}
    if len(trade_m) >= 24:
        ms = sorted(trade_m.keys())
        vals = [trade_m[m] for m in ms]
        cur_m, cur_v = ms[-1], vals[-1]
        p80 = _percentile(vals, 80)
        p95 = _percentile(vals, 95)
        last12 = ms[-12:]
        hi_m = max(last12, key=lambda m: trade_m[m])
        hi_v = trade_m[hi_m]
        if cur_v >= p95:
            level, badge = "alert", "경계"
            headline_parts.append("관세(경계)")
        elif cur_v >= p80:
            level, badge = "warn", "주의"
            headline_parts.append("관세(주의)")
        else:
            level, badge = "calm", "평온"
        event_items.append({
            "title": "관세·무역정책 불확실성",
            "level": level,
            "badge": badge,
            "main_line": f"무역정책 불확실성 지수 {round(cur_v):,} ({cur_m.replace('-', '.')})",
            "sub_line_1": f"2005년 이후 상위 20% {round(p80):,}, 상위 5% {round(p95):,}",
            "sub_line_2": f"최근 1년 고점 {round(hi_v):,} ({hi_m.replace('-', '.')})",
        })

    # 3. 미국 경제정책 불확실성 (USEPUINDXM)
    epu_m = fred_monthly.get("USEPUINDXM") or {}
    if len(epu_m) >= 24:
        ms = sorted(epu_m.keys())
        vals = [epu_m[m] for m in ms]
        cur_m, cur_v = ms[-1], vals[-1]
        p80 = _percentile(vals, 80)
        p95 = _percentile(vals, 95)
        last12 = ms[-12:]
        hi_m = max(last12, key=lambda m: epu_m[m])
        hi_v = epu_m[hi_m]
        if cur_v >= p95:
            level, badge = "alert", "경계"
            headline_parts.append("정책 불확실성(경계)")
        elif cur_v >= p80:
            level, badge = "warn", "주의"
            headline_parts.append("정책 불확실성(주의)")
        else:
            level, badge = "calm", "평온"
        event_items.append({
            "title": "정책·거시 불확실성 (EPU)",
            "level": level,
            "badge": badge,
            "main_line": f"미국 경제정책 불확실성 지수 {round(cur_v):,} ({cur_m.replace('-', '.')})",
            "sub_line_1": f"2005년 이후 상위 20% {round(p80):,}, 상위 5% {round(p95):,}",
            "sub_line_2": f"최근 1년 고점 {round(hi_v):,} ({hi_m.replace('-', '.')})",
        })

    headline = " · ".join(headline_parts) if headline_parts else "세 모형 밖의 큰 산업·이벤트 충격은 없어요"
    return {
        "headline": headline,
        "sector": sector_items,
        "events": event_items,
    }


def _build_calendar(now_kst: datetime) -> Tuple[str, List[Dict[str, str]]]:
    today = now_kst.date()
    upcoming_fomc = [d for d in FOMC_DATES if date.fromisoformat(d) >= today]
    next_fomc = upcoming_fomc[0] if upcoming_fomc else "정기 FOMC 일정 기준"

    events: List[Dict[str, str]] = []
    for d in upcoming_fomc[:4]:
        dday = (date.fromisoformat(d) - today).days
        events.append({
            "date": d,
            "dday": f"D-{dday}" if dday > 0 else "D-Day",
            "title": "FOMC 기준금리 결정",
            "category": "FOMC",
            "importance": "high",
        })

    # Add recurring monthly US macro releases for next 2 months
    y, m = today.year, today.month
    for offset in range(0, 2):
        mm = ((m - 1 + offset) % 12) + 1
        yy = y + ((m - 1 + offset) // 12)
        for day_num, title, cat in [
            (7, "미국 비농업 고용보고서 (NFP)", "고용"),
            (13, "미국 소비자물가지수 (CPI)", "물가"),
            (28, "미국 개인소비지출 물가 (PCE)", "물가"),
        ]:
            cand = date(yy, mm, day_num)
            if cand >= today:
                dday = (cand - today).days
                events.append({
                    "date": cand.isoformat(),
                    "dday": f"D-{dday}" if dday > 0 else "D-Day",
                    "title": title,
                    "category": cat,
                    "importance": "medium",
                })
    events.sort(key=lambda x: x["date"])
    return next_fomc, events[:8]


def build_macro_bundle(quotes: Dict[str, Dict[str, Any]], now_kst: datetime) -> Dict[str, Any]:
    """FRED 공개 CSV + Yahoo Finance 시계열을 병렬 수집해 매크로 맵/충격/FOMC 번들 생성."""
    fred_raw: Dict[str, List[Tuple[str, float]]] = {}
    yahoo_m_raw: Dict[str, List[Tuple[str, float]]] = {}
    yahoo_d_raw: Dict[str, List[Tuple[str, float]]] = {}

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        f_futures = {ex.submit(_fetch_fred_csv, sid): sid for sid in FRED_SERIES}
        ym_futures = {ex.submit(_fetch_yahoo_series, t, "22y", "1mo"): t for t in YAHOO_MONTHLY_TICKERS}
        yd_futures = {ex.submit(_fetch_yahoo_series, t, "6mo", "1d"): t for t in YAHOO_DAILY_TICKERS}

        for fut, sid in f_futures.items():
            fred_raw[sid] = fut.result()
        for fut, t in ym_futures.items():
            yahoo_m_raw[t] = fut.result()
        for fut, t in yd_futures.items():
            yahoo_d_raw[t] = fut.result()

    fred_m = {k: _to_monthly(v) for k, v in fred_raw.items()}
    yahoo_m = {k: _to_monthly(v) for k, v in yahoo_m_raw.items()}

    # Build 3-index Macro Maps
    index_maps: Dict[str, Any] = {}
    for key, label, ticker in [
        ("sp500", "S&P500", "^GSPC"),
        ("nasdaq", "나스닥", "^IXIC"),
        ("nasdaq100", "나스닥100", "^NDX"),
    ]:
        res = _build_index_macro_map(
            key=key,
            label=label,
            idx_monthly=yahoo_m.get(ticker) or {},
            walcl_m=fred_m.get("WALCL") or {},
            nfci_m=fred_m.get("NFCI") or {},
            dgs10_m=fred_m.get("DGS10") or {},
            ig_spread_m=fred_m.get("BAMLC0A0CM") or {},
            cp_m=fred_m.get("CP") or {},
            gdpdef_m=fred_m.get("GDPDEF") or {},
        )
        if res:
            index_maps[key] = res

    # Indicator shocks
    combined_monthly = {**fred_m, **yahoo_m}
    indicator_shocks = _compute_indicator_shocks(combined_monthly)

    # Market shocks
    market_shocks = _compute_market_shocks(yahoo_d_raw, yahoo_m, fred_m)

    # FOMC & rates from latest FRED values
    def _last_val(sid: str, fallback: float) -> float:
        rows = fred_raw.get(sid) or []
        return rows[-1][1] if rows else fallback

    tar_l = _last_val("DFEDTARL", 0.0)
    tar_u = _last_val("DFEDTARU", 0.0)
    if tar_l > 0 and tar_u <= tar_l:
        tar_u = round(tar_l + 0.25, 2)
    elif tar_u > 0 and tar_l <= 0:
        tar_l = round(max(0.0, tar_u - 0.25), 2)
    elif tar_l <= 0 and tar_u <= 0:
        tar_l, tar_u = 4.00, 4.25
    effr = _last_val("EFFR", _last_val("FEDFUNDS", 3.88))
    us2y = _last_val("DGS2", 4.85)
    us10y = _last_val("DGS10", quotes.get("^TNX", {}).get("price", 5.04))
    real10y = _last_val("DFII10", 2.87)
    spread_10_2 = round(us10y - us2y, 2)
    next_fomc, calendar = _build_calendar(now_kst)

    # FOMC 기준금리 상단(DFEDTARU) 10년 월별 시계열 + 2026~2027 회의 일정표
    dfedtaru_m = fred_m.get("DFEDTARU") or {}
    fomc_rate_series = [
        {"ym": ym, "rate": round(dfedtaru_m[ym], 2)}
        for ym in sorted(dfedtaru_m.keys())[-120:]
    ]
    today_d = now_kst.date()
    fomc_schedule = [
        {
            "date": d,
            "year": d[:4],
            "status": "예정" if date.fromisoformat(d) >= today_d else "완료",
            "dday": (
                f"D-{(date.fromisoformat(d) - today_d).days}"
                if date.fromisoformat(d) >= today_d
                else "완료"
            ),
        }
        for d in FOMC_DATES
    ]

    # 밤사이 시장 (미국 선물 ES=F, NQ=F + 원/달러)
    overnight_markets: List[Dict[str, Any]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex_ov:
        ov_futs = {
            ex_ov.submit(_fetch_yahoo_series, tk, "5d", "1d"): (tk, nm, mk)
            for tk, nm, mk in OVERNIGHT_SPECS
        }
        for fut, (tk, nm, mk) in ov_futs.items():
            pts = fut.result()
            if len(pts) >= 2:
                cur_p, prev_p = pts[-1][1], pts[-2][1]
                chg_p = ((cur_p - prev_p) / prev_p * 100.0) if prev_p > 0 else 0.0
                overnight_markets.append({
                    "ticker": tk,
                    "name": nm,
                    "market": mk,
                    "price": round(cur_p, 2),
                    "change_pct": round(chg_p, 2),
                })

    # 오늘의 미국·국내 시장 자동 브리핑
    sp_q = quotes.get("^GSPC", {})
    nq_q = quotes.get("^IXIC", {})
    dji_q = quotes.get("^DJI", {})
    sox_q = quotes.get("^SOX", {})
    ks_q = quotes.get("^KS11", {})
    kq_q = quotes.get("^KQ11", {})
    vix_q = quotes.get("^VIX", {})
    sp_c = float(sp_q.get("change_pct", 0.0))
    sox_c = float(sox_q.get("change_pct", 0.0))
    ks_c = float(ks_q.get("change_pct", 0.0))
    us_dir = "상승" if sp_c > 0.2 else ("하락" if sp_c < -0.2 else "보합")
    market_brief = {
        "title": f"뉴욕증시 {us_dir} 마감 · S&P500 {sp_c:+.2f}%, 반도체(SOX) {sox_c:+.2f}%",
        "body": (
            f"미국 S&P500은 {sp_q.get('price', 0):,.1f}({sp_c:+.2f}%), "
            f"나스닥은 {nq_q.get('price', 0):,.1f}({float(nq_q.get('change_pct', 0)):+.2f}%), "
            f"다우는 {dji_q.get('price', 0):,.1f}({float(dji_q.get('change_pct', 0)):+.2f}%)를 기록했습니다. "
            f"미국채 10년물 금리는 {us10y:.2f}%, VIX 공포지수는 {float(vix_q.get('price', 0)):.2f}이며, "
            f"국내 코스피는 {ks_q.get('price', 0):,.1f}({ks_c:+.2f}%), 코스닥은 {kq_q.get('price', 0):,.1f}({float(kq_q.get('change_pct', 0)):+.2f}%) 흐름입니다."
        ),
        "updated_label": now_kst.strftime("%m/%d %H:%M 기준"),
    }

    # Derive 3-axis summary from S&P500 macro map (for backwards compatibility)
    sp_map = index_maps.get("sp500")
    if sp_map and sp_map.get("models"):
        axes = []
        for m in sp_map["models"]:
            s = m["sigma"]
            status = "우호" if s <= -0.3 else ("중립" if s < 0.8 else "경계")
            axes.append({
                "name": m["name"],
                "subtitle": m["subtitle"],
                "status": status,
                "sigma": m["sigma"],
                "favorable": 3 if status == "우호" else (2 if status == "중립" else 1),
                "unfavorable": 1 if status == "우호" else (2 if status == "중립" else 3),
            })
    else:
        axes = [
            {"name": "유동성", "subtitle": "연준자산·금융여건", "status": "중립", "sigma": 0.0, "favorable": 2, "unfavorable": 2},
            {"name": "금리", "subtitle": "10년물·회사채 스프레드", "status": "중립", "sigma": 0.0, "favorable": 2, "unfavorable": 2},
            {"name": "이익", "subtitle": "실질 기업이익(분기)", "status": "중립", "sigma": 0.0, "favorable": 2, "unfavorable": 2},
        ]

    # Hot indicators snapshot
    hot_indicators = [
        {"group": "유동성", "name": "연준 총자산 (WALCL)", "value": f"${_last_val('WALCL', 6758000)/1_000_000:.2f}T", "sub": "주간 FRED"},
        {"group": "유동성", "name": "금융여건 (NFCI)", "value": f"{_last_val('NFCI', -0.46):+.2f}", "sub": "0 미만 완화"},
        {"group": "금리", "name": "미국채 10년물", "value": f"{us10y:.2f}%", "sub": f"10Y-2Y {spread_10_2:+.2f}%p"},
        {"group": "금리", "name": "실질 10년물 (TIPS)", "value": f"{real10y:.2f}%", "sub": "DFII10"},
        {"group": "신용", "name": "투자등급 스프레드", "value": f"{_last_val('BAMLC0A0CM', 0.96):.2f}%p", "sub": "IG OAS"},
        {"group": "신용", "name": "하이일드 스프레드", "value": f"{_last_val('BAMLH0A0HYM2', 3.51):.2f}%p", "sub": "HY OAS"},
        {"group": "원자재", "name": "WTI 유가", "value": f"${(yahoo_m.get('CL=F') or {}).get(sorted((yahoo_m.get('CL=F') or {'': 0}).keys())[-1], 0):.2f}", "sub": "CL=F"},
        {"group": "원자재", "name": "구리 선물", "value": f"${(yahoo_m.get('HG=F') or {}).get(sorted((yahoo_m.get('HG=F') or {'': 0}).keys())[-1], 0):.2f}", "sub": "HG=F"},
    ]

    return {
        "updated_at": f"업데이트 {now_kst.strftime('%Y-%m-%d %H:%M')} KST · 미국 지표, 한국 시간 기준",
        "reestimated_at": now_kst.strftime("%m-%d %H:%M"),
        "generated_at_iso": now_kst.isoformat(),
        "fomc": {
            "target_range": f"{tar_l:.2f} - {tar_u:.2f}%",
            "effective_rate": f"{effr:.2f}%",
            "us2y": f"{us2y:.2f}%",
            "us10y": f"{us10y:.2f}%",
            "real10y": f"{real10y:.2f}%",
            "spread_10_2": f"{spread_10_2:+.2f}%p",
            "next_meeting": next_fomc,
            "rate_series": fomc_rate_series,
            "schedule": fomc_schedule,
        },
        "axes": axes,
        "macro_map": index_maps,
        "indicator_shocks": indicator_shocks,
        "market_shocks": market_shocks,
        "hot_indicators": hot_indicators,
        "overnight_markets": overnight_markets,
        "market_brief": market_brief,
        "calendar": calendar,
    }
