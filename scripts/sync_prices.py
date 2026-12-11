import os
from datetime import datetime, timezone
import yfinance as yf
from supabase import create_client

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_SERVICE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]


def fetch_latest_close(ticker: str) -> float | None:
    try:
        hist = yf.Ticker(ticker).history(period="5d")
        if hist.empty:
            return None
        return float(hist["Close"].dropna().iloc[-1])
    except Exception as e:
        print(f"[WARN] {ticker} 조회 실패: {e}")
        return None


def main():
    supabase = create_client(SUPABASE_URL, SUPABASE_SERVICE_KEY)

    # 1. 등록된 모든 보유 종목 티커 조회
    res = supabase.table("portfolio_holdings").select("ticker, currency").execute()
    tickers = {row["ticker"]: row["currency"] for row in (res.data or [])}
    tickers["USDKRW=X"] = "KRW"

    rows = []
    now_iso = datetime.now(timezone.utc).isoformat()

    for ticker, currency in tickers.items():
        price = fetch_latest_close(ticker)
        if price is not None:
            rows.append({
                "ticker": ticker,
                "close_price": round(price, 4),
                "currency": currency,
                "updated_at": now_iso,
            })

    if rows:
        supabase.table("market_prices").upsert(rows, on_conflict="ticker").execute()
        print(f"[OK] {len(rows)}개 시세/환율 업데이트 완료")


if __name__ == "__main__":
    main()
