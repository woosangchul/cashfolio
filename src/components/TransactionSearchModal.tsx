'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Search, ShoppingBag, Wallet, X } from 'lucide-react';
import type { Account, Category, Transaction } from '@/types/database';
import { formatKRW, shiftMonth } from '@/lib/format';
import { getBackdropCloseProps } from '@/lib/modalBackdrop';

type FlowFilter = 'ALL' | 'EXPENSE' | 'INCOME' | 'TRANSFER';
type PeriodFilter = 'MONTH' | '3M' | 'ALL';

interface Props {
  monthKey: string;
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  hideAmounts?: boolean;
  /** 수정 모달이 위에 떠 있을 때 Esc 등 키 입력을 무시 */
  suspended?: boolean;
  onClose: () => void;
  onSelect: (tx: Transaction) => void;
}

function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-[#FFF3C4] text-inherit rounded-[3px] px-0.5">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export default function TransactionSearchModal({
  monthKey,
  transactions,
  accounts,
  categories,
  hideAmounts = false,
  suspended = false,
  onClose,
  onSelect,
}: Props) {
  const [query, setQuery] = useState('');
  const [flowFilter, setFlowFilter] = useState<FlowFilter>('ALL');
  const [period, setPeriod] = useState<PeriodFilter>('3M');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const mask = (str: string) => (hideAmounts ? '••••원' : str);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (suspended) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, suspended]);

  const accountName = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);
  const categoryName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const getCatName = (t: Transaction) =>
    t.flow_type === 'TRANSFER' ? '이체' : (t.category_id && categoryName.get(t.category_id)) || '미분류';
  const getAccName = (id: string | null) => (id && accountName.get(id)) || '-';

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/[,원\s]/g, '');
    const isNumeric = /^\d+$/.test(digits);
    const fromMonth = period === 'MONTH' ? monthKey : period === '3M' ? shiftMonth(monthKey, -2) : null;
    const endMonth = monthKey;

    return transactions
      .filter((t) => {
        const m = t.trans_date.slice(0, 7);
        if (fromMonth && (m < fromMonth || m > endMonth)) return false;
        if (flowFilter !== 'ALL' && t.flow_type !== flowFilter) return false;
        if (!q) return true;
        const haystack = [
          t.memo,
          getCatName(t),
          getAccName(t.account_id),
          t.to_account_id ? getAccName(t.to_account_id) : '',
        ]
          .join(' ')
          .toLowerCase();
        if (haystack.includes(q)) return true;
        return isNumeric && String(Math.round(t.amount)).includes(digits);
      })
      .sort((a, b) => b.trans_date.localeCompare(a.trans_date));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, query, flowFilter, period, monthKey, accountName, categoryName]);

  const summary = useMemo(() => {
    let expense = 0;
    let income = 0;
    results.forEach((t) => {
      if (t.flow_type === 'EXPENSE') expense += t.amount;
      else if (t.flow_type === 'INCOME') income += t.amount;
    });
    return { expense, income };
  }, [results]);

  const hasQueryOrFilter = query.trim() !== '' || flowFilter !== 'ALL';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-search-title"
      {...getBackdropCloseProps(onClose)}
      className="fixed inset-0 z-50 bg-[#181C23]/40 backdrop-blur-[2px] flex items-end md:items-center justify-center md:p-5"
    >
      <div className="w-full max-w-[430px] md:max-w-[520px] h-[88vh] md:h-[80vh] bg-white rounded-t-[24px] md:rounded-[24px] shadow-xl flex flex-col overflow-hidden">
        {/* Header + Search Input */}
        <div className="shrink-0 px-5 md:px-6 pt-3 md:pt-6 pb-3 flex flex-col gap-3 border-b border-[#F2F4F6]">
          <div className="md:hidden w-10 h-1 rounded-full bg-[#E5E8EB] mx-auto" aria-hidden="true" />
          <header className="flex items-center justify-between gap-3">
            <h2 id="tx-search-title" className="text-[17px] font-bold text-[#181C23]">
              내역 검색
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="검색 닫기"
              className="inline-flex items-center justify-center w-9 h-9 -mr-1.5 rounded-full text-[#4E5968] hover:bg-[#F2F4F6] hover:text-[#181C23] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </header>

          <label className="flex items-center gap-2 h-11 px-3.5 rounded-[12px] bg-[#F2F4F6] focus-within:ring-2 focus-within:ring-[#3182F6] focus-within:bg-white transition">
            <Search className="w-[18px] h-[18px] text-[#8B95A1] shrink-0" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="거래처, 메모, 카테고리, 계좌, 금액"
              className="flex-1 min-w-0 bg-transparent border-0 p-0 text-[14px] text-[#181C23] placeholder:text-[#8B95A1] focus:outline-none focus:ring-0 [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                aria-label="검색어 지우기"
                className="w-5 h-5 rounded-full bg-[#B0B8C1] text-white inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-3 h-3" strokeWidth={3} />
              </button>
            )}
          </label>

          {/* Filters */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {(
                [
                  ['ALL', '전체'],
                  ['EXPENSE', '지출'],
                  ['INCOME', '수입'],
                  ['TRANSFER', '이체'],
                ] as [FlowFilter, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFlowFilter(key)}
                  aria-pressed={flowFilter === key}
                  className={`px-3 py-1 rounded-full text-[12px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    flowFilter === key
                      ? 'bg-[#181C23] text-white'
                      : 'bg-[#F2F4F6] text-[#4E5968] hover:text-[#181C23]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as PeriodFilter)}
              aria-label="검색 기간"
              className="h-7 pl-2.5 pr-7 rounded-full bg-[#F2F4F6] border-0 text-[12px] font-semibold text-[#333D4B] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3182F6] shrink-0"
            >
              <option value="MONTH">이번 달</option>
              <option value="3M">최근 3개월</option>
              <option value="ALL">전체 기간</option>
            </select>
          </div>
        </div>

        {/* Result Summary */}
        <div className="shrink-0 px-5 md:px-6 py-2.5 flex items-center justify-between gap-2 bg-[#FAFBFC] text-[12px] text-[#4E5968] tabular-nums">
          <span>
            검색 결과 <strong className="text-[#181C23] font-semibold">{results.length.toLocaleString('ko-KR')}</strong>건
          </span>
          <span className="flex items-center gap-2">
            {summary.expense > 0 && (
              <span>
                지출 <strong className="text-[#181C23] font-semibold">{mask(formatKRW(summary.expense))}</strong>
              </span>
            )}
            {summary.income > 0 && (
              <span>
                수입 <strong className="text-[#027E4D] font-semibold">{mask(formatKRW(summary.income))}</strong>
              </span>
            )}
          </span>
        </div>

        {/* Results */}
        <div className="flex-1 min-h-0 overflow-y-auto px-3 md:px-4 py-2">
          {results.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center gap-2 text-center px-6">
              <div className="w-12 h-12 rounded-full bg-[#F2F4F6] text-[#8B95A1] flex items-center justify-center">
                <Search className="w-5 h-5" />
              </div>
              <p className="text-[14px] font-semibold text-[#333D4B]">
                {hasQueryOrFilter ? '검색 결과가 없어요' : '이 기간에 거래 내역이 없어요'}
              </p>
              <p className="text-[12px] text-[#8B95A1]">
                {period !== 'ALL' ? '기간을 전체 기간으로 바꿔서 다시 찾아보세요' : '다른 검색어로 찾아보세요'}
              </p>
            </div>
          ) : (
            <ul className="flex flex-col">
              {results.map((t, idx) => {
                const catName = getCatName(t);
                const title = t.memo || catName;
                const prev = results[idx - 1];
                const showDate = !prev || prev.trans_date !== t.trans_date;
                const Icon = t.flow_type === 'INCOME' ? Wallet : t.flow_type === 'TRANSFER' ? ArrowLeftRight : ShoppingBag;
                const iconTone =
                  t.flow_type === 'INCOME'
                    ? 'bg-[#E8FAF2] text-[#027E4D]'
                    : t.flow_type === 'TRANSFER'
                      ? 'bg-[#F2F4F6] text-[#4E5968]'
                      : 'bg-[#E8F3FF] text-[#0059B9]';
                return (
                  <li key={t.id}>
                    {showDate && (
                      <p className="px-2 pt-3 pb-1 text-[12px] font-semibold text-[#8B95A1] tabular-nums">
                        {t.trans_date.replace(/-/g, '.')}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelect(t)}
                      className="w-full flex items-center justify-between gap-3 px-2 py-2.5 rounded-[12px] hover:bg-[#F7F8FA] text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${iconTone}`}>
                          <Icon className="w-[18px] h-[18px]" />
                        </span>
                        <div className="flex flex-col min-w-0">
                          <span className="text-[14px] font-medium text-[#181C23] truncate">
                            <Highlight text={title} query={query} />
                          </span>
                          <span className="text-[12px] text-[#8B95A1] truncate">
                            <Highlight text={catName} query={query} /> ·{' '}
                            <Highlight text={getAccName(t.account_id)} query={query} />
                            {t.flow_type === 'TRANSFER' && t.to_account_id ? (
                              <>
                                {' → '}
                                <Highlight text={getAccName(t.to_account_id)} query={query} />
                              </>
                            ) : null}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`text-[15px] font-bold tabular-nums shrink-0 ${
                          t.flow_type === 'INCOME'
                            ? 'text-[#027E4D]'
                            : t.flow_type === 'TRANSFER'
                              ? 'text-[#4E5968]'
                              : 'text-[#181C23]'
                        }`}
                      >
                        {mask(
                          `${t.flow_type === 'INCOME' ? '+' : t.flow_type === 'EXPENSE' ? '-' : ''}${formatKRW(t.amount)}`
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
