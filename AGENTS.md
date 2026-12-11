# Project Architecture & Conventions

## Overview
- Responsive Web + PWA personal/household ledger & stock portfolio tracker.
- Single Next.js App Router codebase (`src/`) backed directly by Supabase PostgreSQL + RLS.

## Core Data Rules
- **Multi-user & Family Sharing**: All user data is scoped by `household_id` and enforced via PostgreSQL RLS (`get_my_household_ids()`).
- **Accounting Consistency**:
  - Bank/Cash/Brokerage accounts store positive balances.
  - Credit cards (`type = 'CARD'`) accumulate unpaid spending as negative balances.
  - Paying a credit card bill is recorded as `flow_type = 'TRANSFER'` from Bank (`account_id`) to Card (`to_account_id`), preventing double counting of expenses.
  - Account balances are automatically synchronized on `INSERT / UPDATE / DELETE` of `transactions` via `trg_transactions_balance`.
- **Market Data**: `market_prices` is updated by `scripts/sync_prices.py` using `service_role` key; frontend reads cached prices and FX (`USDKRW=X`).

## UI Design System
- Minimal fintech aesthetic: `#F7F8FA` background, `#FFFFFF` cards with `1px #ECEEF2` borders, `#3182F6` primary accent, Pretendard font with `tabular-nums`.
- Korean stock convention: positive returns in `#F04452` (red), negative returns in `#3182F6` (blue).
- Desktop: fixed left sidebar (`lg:w-64`); Mobile: fixed bottom 5-tab bar with center floating `+` trigger.
