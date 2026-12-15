'use client';

import { useMemo, useState } from 'react';
import { Pencil, RefreshCw, Trash2 } from 'lucide-react';
import type { Account, Category, Transaction } from '@/types/database';
import { formatKRW, shiftMonth } from '@/lib/format';
import QuickAddModal from './QuickAddModal';

type TransactionInput = Omit<Transaction, 'id' | 'household_id' | 'created_by' | 'creator'>;

interface Props {
  monthKey: string;
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  onUpdate: (id: string, payload: TransactionInput) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onBatchImport: (items: TransactionInput[]) => Promise<void>;
}

type Filter = 'ALL' | 'FIXED' | 'VARIABLE' | 'INCOME' | 'TRANSFER';

export default function TransactionsView({
  monthKey,
  transactions,
  accounts,
  categories,
  onUpdate,
  onDelete,
  onBatchImport,
}: Props) {
  const [filter, setFilter] = useState<Filter>('ALL');
  const [importing, setImporting] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  const monthTxs = useMemo(() => {
    return transactions
      .filter((t) => t.trans_date.startsWith(monthKey))
      .filter((t) => {
        if (filter === 'ALL') return true;
        if (filter === 'FIXED') return t.flow_type === 'EXPENSE' && t.expense_type === 'FIXED';
        if (filter === 'VARIABLE') return t.flow_type === 'EXPENSE' && t.expense_type === 'VARIABLE';
        return t.flow_type === filter;
      });
  }, [transactions, monthKey, filter]);

  // 지난달 반복 고정비 일괄 불러오기 (월말 일자 자동 보정)
  const handleImportRecurring = async () => {
    const prevKey = shiftMonth(monthKey, -1);
    const prevRecurring = transactions.filter(
      (t) => t.trans_date.startsWith(prevKey) && t.flow_type === 'EXPENSE' && (t.is_recurring || t.expense_type === 'FIXED')
    );

    if (prevRecurring.length === 0) {
      alert('지난달에 등록된 고정비 내역이 없습니다.');
      return;
    }

    if (!confirm(`지난달 고정비 ${prevRecurring.length}건을 ${monthKey}월로 일괄 등록할까요?`)) {
      return;
    }

    const [y, m] = monthKey.split('-').map(Number);
    const maxDay = new Date(y, m, 0).getDate();

    setImporting(true);
    try {
      const payload = prevRecurring.map((t) => {
        const day = Math.min(Number(t.trans_date.slice(8, 10)), maxDay);
        return {
          account_id: t.account_id,
          to_account_id: null,
          category_id: t.category_id,
          trans_date: `${monthKey}-${String(day).padStart(2, '0')}`,
          amount: t.amount,
          flow_type: 'EXPENSE' as const,
          expense_type: 'FIXED' as const,
          is_recurring: true,
          memo: t.memo,
        };
      });
      await onBatchImport(payload);
    } finally {
      setImporting(false);
    }
  };

  const getAccountName = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? '-';
  const getCategoryName = (id: string | null) => categories.find((c) => c.id === id)?.name ?? '이체';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {([
            ['ALL', '전체'],
            ['FIXED', '고정비'],
            ['VARIABLE', '변동비'],
            ['INCOME', '수입'],
            ['TRANSFER', '이체'],
          ] as [Filter, string][]).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                filter === key
                  ? 'bg-[#191F28] text-white'
                  : 'bg-white border border-[#ECEEF2] text-[#4E5968] hover:bg-[#F2F4F6]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          onClick={handleImportRecurring}
          disabled={importing}
          className="px-3.5 py-2 rounded-xl bg-white border border-[#ECEEF2] hover:bg-[#F7F8FA] text-xs font-semibold text-[#3182F6] flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${importing ? 'animate-spin' : ''}`} />
          지난달 고정비 불러오기
        </button>
      </div>

      <section className="bg-white border border-[#ECEEF2] rounded-2xl overflow-hidden">
        {monthTxs.length === 0 ? (
          <p className="py-16 text-center text-sm text-[#8B95A1]">조건에 해당하는 거래 내역이 없습니다.</p>
        ) : (
          <div className="divide-y divide-[#F2F4F6]">
            {monthTxs.map((t) => (
              <div
                key={t.id}
                className="px-4 lg:px-6 py-3.5 flex items-center justify-between gap-3 hover:bg-[#FAFBFD]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[#8B95A1] tabular-nums">{t.trans_date.slice(5)}</span>
                    <span className="text-sm font-semibold text-[#191F28] truncate">
                      {t.memo || getCategoryName(t.category_id)}
                    </span>
                    {t.expense_type === 'FIXED' && (
                      <span className="px-1.5 py-0.5 rounded bg-[#3182F6]/10 text-[#3182F6] text-[10px] font-semibold">
                        고정
                      </span>
                    )}
                    {t.expense_type === 'VARIABLE' && (
                      <span className="px-1.5 py-0.5 rounded bg-[#F2F4F6] text-[#6B7684] text-[10px] font-semibold">
                        변동
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#8B95A1] mt-0.5">
                    {getCategoryName(t.category_id)} · {getAccountName(t.account_id)}
                    {t.flow_type === 'TRANSFER' && ` → ${getAccountName(t.to_account_id)}`}
                    {t.creator?.display_name && ` · ${t.creator.display_name}`}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`text-sm font-bold tabular-nums mr-1 ${
                      t.flow_type === 'INCOME'
                        ? 'text-[#3182F6]'
                        : t.flow_type === 'TRANSFER'
                        ? 'text-[#6B7684]'
                        : 'text-[#191F28]'
                    }`}
                  >
                    {t.flow_type === 'INCOME' ? '+' : t.flow_type === 'EXPENSE' ? '-' : ''}
                    {formatKRW(t.amount)}
                  </span>
                  <button
                    onClick={() => setEditingTx(t)}
                    className="p-1.5 text-[#B0B8C1] hover:text-[#3182F6] cursor-pointer"
                    aria-label="수정"
                    title="거래 수정"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => confirm('이 거래를 삭제할까요?') && onDelete(t.id)}
                    className="p-1.5 text-[#B0B8C1] hover:text-[#F04452] cursor-pointer"
                    aria-label="삭제"
                    title="거래 삭제"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {editingTx && (
        <QuickAddModal
          key={editingTx.id}
          accounts={accounts}
          categories={categories}
          editingTransaction={editingTx}
          onClose={() => setEditingTx(null)}
          onSubmit={(payload) => onUpdate(editingTx.id, payload)}
        />
      )}
    </div>
  );
}
