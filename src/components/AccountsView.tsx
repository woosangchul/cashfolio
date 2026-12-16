'use client';

import { useMemo, useState } from 'react';
import { Pencil, Plus, Check, X } from 'lucide-react';
import type { Account, AccountType, MarketPrice, PortfolioHolding } from '@/types/database';
import { formatCompactKRW, formatKRW } from '@/lib/format';

interface Props {
  accounts: Account[];
  holdings: PortfolioHolding[];
  prices: Record<string, MarketPrice>;
  usdKrw: number;
  hideAmounts?: boolean;
  onAddAccount: (p: Pick<Account, 'name' | 'type' | 'owner_name' | 'balance'>) => Promise<void>;
  onUpdateBalance: (id: string, balance: number) => Promise<void>;
}

const TYPE_META: Record<AccountType, { badge: string; label: string; bg: string; text: string }> = {
  BANK: { badge: '입출', label: '입출금 · 예금', bg: 'bg-[#E8F3FF]', text: 'text-[#0059B9]' },
  BROKERAGE: { badge: '증권', label: '증권 · 투자', bg: 'bg-[#E8FAF2]', text: 'text-[#027E4D]' },
  CASH: { badge: '현금', label: '현금 · 기타', bg: 'bg-[#FEF6E6]', text: 'text-[#B45309]' },
  CARD: { badge: '카드', label: '신용카드', bg: 'bg-[#FEF6E6]', text: 'text-[#B45309]' },
};

export function getAccountBadgeMeta(account: Account) {
  const lower = account.name.toLowerCase();
  if (account.balance < 0 && account.type !== 'CARD') {
    return { badge: '대출', label: '대출 · 마이너스', bg: 'bg-[#FFF0F1]', text: 'text-[#C93945]' };
  }
  if (lower.includes('cma')) {
    return { badge: 'CMA', label: 'CMA · 비상금', bg: 'bg-[#E8FAF2]', text: 'text-[#027E4D]' };
  }
  if (lower.includes('연금') || lower.includes('isa') || lower.includes('irp')) {
    return { badge: '연금', label: '절세 · 연금', bg: 'bg-[#E8FAF2]', text: 'text-[#027E4D]' };
  }
  if (lower.includes('금') || lower.includes('채권')) {
    return { badge: '금', label: '현물 · 채권', bg: 'bg-[#FEF6E6]', text: 'text-[#B45309]' };
  }
  return TYPE_META[account.type];
}

export default function AccountsView({
  accounts,
  holdings,
  prices,
  usdKrw,
  hideAmounts = false,
  onAddAccount,
  onUpdateBalance,
}: Props) {
  const [filter, setFilter] = useState<'all' | 'asset' | 'debt'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [addingOpen, setAddingOpen] = useState(false);

  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('BANK');
  const [ownerName, setOwnerName] = useState('공동');
  const [balance, setBalance] = useState('0');
  const [saving, setSaving] = useState(false);

  const mask = (str: string) => (hideAmounts ? '••••원' : str);

  const stockEvalByAccount = useMemo(() => {
    const map = new Map<string, number>();
    holdings.forEach((h) => {
      const price = prices[h.ticker]?.close_price ?? h.avg_price;
      const fx = h.currency === 'USD' ? usdKrw : 1;
      map.set(h.account_id, (map.get(h.account_id) ?? 0) + h.quantity * price * fx);
    });
    return map;
  }, [holdings, prices, usdKrw]);

  const { totalAssets, totalDebt, filteredAccounts } = useMemo(() => {
    let assets = 0;
    let debt = 0;
    accounts.forEach((a) => {
      const stockEval = stockEvalByAccount.get(a.id) ?? 0;
      const total = a.balance + stockEval;
      if (a.type === 'CARD' || total < 0) {
        debt += Math.abs(Math.min(0, total));
      } else {
        assets += total;
      }
    });

    const filtered = accounts.filter((a) => {
      const isDebt = a.type === 'CARD' || a.balance < 0;
      if (filter === 'asset') return !isDebt;
      if (filter === 'debt') return isDebt;
      return true;
    });

    return { totalAssets: assets, totalDebt: debt, filteredAccounts: filtered };
  }, [accounts, stockEvalByAccount, filter]);

  const handleSaveEdit = async (id: string) => {
    const parsed = Number(editValue);
    if (Number.isNaN(parsed)) return;
    setSaving(true);
    try {
      await onUpdateBalance(id, parsed);
      setEditingId(null);
    } finally {
      setSaving(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onAddAccount({
        name: name.trim(),
        type,
        owner_name: ownerName.trim() || '공동',
        balance: Number(balance) || 0,
      });
      setName('');
      setBalance('0');
      setAddingOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* 상단 요약 카드 */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-[24px] p-6 flex flex-col justify-between gap-2">
          <span className="text-[13px] font-semibold text-[#4E5968]">계좌 · 투자 총자산</span>
          <p className="font-display text-2xl font-extrabold text-[#181C23] tabular-nums">
            {mask(formatCompactKRW(totalAssets))}
          </p>
          <span className="text-xs text-[#4E5968]">예수금 및 보유 주식 평가 포함</span>
        </div>

        <div className="bg-white rounded-[24px] p-6 flex flex-col justify-between gap-2">
          <span className="text-[13px] font-semibold text-[#4E5968]">총 부채 · 카드 미결제</span>
          <p className="font-display text-2xl font-extrabold text-[#C93945] tabular-nums">
            {mask(formatCompactKRW(totalDebt))}
          </p>
          <span className="text-xs text-[#4E5968]">
            순자산 대비 부채율 {totalAssets > 0 ? ((totalDebt / totalAssets) * 100).toFixed(1) : '0.0'}%
          </span>
        </div>

        <div className="bg-white rounded-[24px] p-6 flex flex-col justify-between gap-2">
          <span className="text-[13px] font-semibold text-[#4E5968]">순 계좌 잔액</span>
          <p className="font-display text-2xl font-extrabold text-[#0059B9] tabular-nums">
            {mask(formatCompactKRW(totalAssets - totalDebt))}
          </p>
          <button
            type="button"
            onClick={() => setAddingOpen((v) => !v)}
            className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#E8F3FF] text-[#0059B9] text-xs font-semibold hover:bg-[#BDDEFD] transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            새 계좌 · 카드 추가
          </button>
        </div>
      </section>

      {/* 새 계좌 추가 폼 */}
      {addingOpen && (
        <form
          onSubmit={handleAdd}
          className="bg-white rounded-[24px] p-6 flex flex-col gap-4 border border-[#E5E8EB]"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-bold text-[#181C23]">계좌 / 결제수단 추가</h2>
            <button
              type="button"
              onClick={() => setAddingOpen(false)}
              className="w-8 h-8 rounded-full bg-[#F7F8FA] text-[#4E5968] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            <input
              placeholder="계좌명 (예: 비상금 CMA)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="sm:col-span-2 h-11 px-3.5 rounded-[12px] border border-[#E5E8EB] text-sm focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
            />
            <select
              value={type}
              onChange={(e) => setType(e.target.value as AccountType)}
              className="h-11 px-3 rounded-[12px] border border-[#E5E8EB] text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
            >
              <option value="BANK">입출금 · CMA</option>
              <option value="BROKERAGE">증권 · 투자계좌</option>
              <option value="CARD">신용카드</option>
              <option value="CASH">현금</option>
            </select>
            <input
              placeholder="소유자 (예: 공동)"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="h-11 px-3.5 rounded-[12px] border border-[#E5E8EB] text-sm focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
            />
            <input
              type="number"
              placeholder="잔액 (카드는 음수)"
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
              className="h-11 px-3.5 rounded-[12px] border border-[#E5E8EB] text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddingOpen(false)}
              className="px-4 h-10 rounded-[12px] bg-[#F7F8FA] text-[#4E5968] text-sm font-semibold cursor-pointer"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 h-10 rounded-[12px] bg-[#0059B9] hover:bg-[#1071E5] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              등록하기
            </button>
          </div>
        </form>
      )}

      {/* 계좌 · 부채 목록 */}
      <section className="bg-white rounded-[24px] p-6 flex flex-col gap-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-bold text-[#181C23]">내 계좌 · 대출 전체</h2>
            <p className="text-[13px] text-[#4E5968] mt-0.5">
              잔액 클릭 시 즉시 보정할 수 있습니다 · 증권계좌는 보유 주식 평가액이 합산됩니다
            </p>
          </div>
          <div
            role="tablist"
            aria-label="계좌 유형 필터"
            className="inline-flex items-center p-1 rounded-full bg-[#F7F8FA] gap-1"
          >
            {([
              ['all', '전체'],
              ['asset', '자산'],
              ['debt', '부채'],
            ] as const).map(([key, label]) => {
              const active = filter === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(key)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-white text-[#181C23] font-semibold shadow-xs'
                      : 'text-[#4E5968] hover:text-[#181C23]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </header>

        <ul className="flex flex-col gap-1.5">
          {filteredAccounts.length === 0 ? (
            <li className="py-10 text-center text-sm text-[#858E9A]">
              표시할 계좌 내역이 없습니다.
            </li>
          ) : (
            filteredAccounts.map((acc) => {
              const meta = getAccountBadgeMeta(acc);
              const stockEval = stockEvalByAccount.get(acc.id) ?? 0;
              const displayTotal = acc.balance + stockEval;
              const isDebt = acc.type === 'CARD' || displayTotal < 0;
              const isEditing = editingId === acc.id;

              return (
                <li
                  key={acc.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-[12px] hover:bg-[#F7F8FA] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-xs font-semibold ${meta.bg} ${meta.text}`}
                    >
                      {meta.badge}
                    </span>
                    <div className="flex flex-col min-w-0">
                      <span className="text-[14px] font-medium text-[#181C23] truncate">
                        {acc.name}
                      </span>
                      <span className="text-[12px] text-[#4E5968] truncate">
                        {acc.owner_name || '공동'} · {meta.label}
                        {stockEval > 0 && !hideAmounts && (
                          <> · 예수금 {formatCompactKRW(acc.balance, { omitWon: true })}</>
                        )}
                      </span>
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        className="w-32 h-9 px-2.5 rounded-[8px] border border-[#3182F6] text-sm text-right tabular-nums bg-white focus:outline-none"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(acc.id)}
                        disabled={saving}
                        className="w-8 h-8 rounded-[8px] bg-[#0059B9] text-white flex items-center justify-center cursor-pointer"
                        aria-label="저장"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="w-8 h-8 rounded-[8px] bg-[#E5E8EB] text-[#4E5968] flex items-center justify-center cursor-pointer"
                        aria-label="취소"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-[15px] font-bold tabular-nums ${
                          acc.type === 'CARD'
                            ? 'text-[#B45309]'
                            : isDebt
                            ? 'text-[#C93945]'
                            : 'text-[#181C23]'
                        }`}
                      >
                        {mask(formatKRW(displayTotal))}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(acc.id);
                          setEditValue(String(acc.balance));
                        }}
                        className="w-8 h-8 rounded-full hover:bg-white text-[#858E9A] hover:text-[#181C23] flex items-center justify-center transition-colors cursor-pointer"
                        title="예수금/잔액 보정"
                        aria-label={`${acc.name} 잔액 보정`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </li>
              );
            })
          )}
        </ul>
      </section>
    </div>
  );
}
