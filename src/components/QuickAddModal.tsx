'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import type { Account, Category, ExpenseType, FlowType, Transaction } from '@/types/database';

interface Props {
  accounts: Account[];
  categories: Category[];
  onClose: () => void;
  onSubmit: (payload: Omit<Transaction, 'id' | 'household_id' | 'created_by' | 'creator'>) => Promise<void>;
}

export default function QuickAddModal({ accounts, categories, onClose, onSubmit }: Props) {
  const [flowType, setFlowType] = useState<FlowType>('EXPENSE');
  const [amount, setAmount] = useState<string>('');
  const [accountId, setAccountId] = useState<string>(accounts[0]?.id ?? '');
  const [toAccountId, setToAccountId] = useState<string>(accounts[1]?.id ?? accounts[0]?.id ?? '');
  const [categoryId, setCategoryId] = useState<string>(
    categories.find((c) => c.flow_type === 'EXPENSE')?.id ?? ''
  );
  const [expenseType, setExpenseType] = useState<ExpenseType>('VARIABLE');
  const [transDate, setTransDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [memo, setMemo] = useState<string>('');
  const [isRecurring, setIsRecurring] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);

  const filteredCategories = categories.filter((c) => c.flow_type === flowType);

  const handleCategorySelect = (cat: Category) => {
    setCategoryId(cat.id);
    if (cat.default_expense_type) {
      setExpenseType(cat.default_expense_type);
      setIsRecurring(cat.default_expense_type === 'FIXED');
    }
  };

  const addQuickAmount = (delta: number) => {
    const current = Number(amount.replace(/,/g, '')) || 0;
    setAmount(String(current + delta));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount.replace(/,/g, ''));
    if (!numeric || numeric <= 0 || !accountId) return;
    if (flowType === 'TRANSFER' && accountId === toAccountId) {
      alert('출금 계좌와 입금 계좌가 동일합니다.');
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        account_id: accountId,
        to_account_id: flowType === 'TRANSFER' ? toAccountId : null,
        category_id: flowType === 'TRANSFER' ? null : categoryId || null,
        trans_date: transDate,
        amount: numeric,
        flow_type: flowType,
        expense_type: flowType === 'EXPENSE' ? expenseType : null,
        is_recurring: flowType === 'EXPENSE' ? isRecurring : false,
        memo: memo.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end md:items-center justify-center">
      <form
        onSubmit={handleSave}
        className="w-full md:max-w-md bg-white rounded-t-3xl md:rounded-3xl p-6 max-h-[90vh] overflow-y-auto space-y-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#191F28]">거래 입력</h2>
          <button type="button" onClick={onClose} className="p-1 text-[#8B95A1] hover:text-[#191F28]">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 거래 유형 탭 */}
        <div className="grid grid-cols-3 p-1 bg-[#F2F4F6] rounded-xl text-xs font-semibold">
          {([
            ['EXPENSE', '지출'],
            ['INCOME', '수입'],
            ['TRANSFER', '이체/카드결제'],
          ] as [FlowType, string][]).map(([type, label]) => (
            <button
              type="button"
              key={type}
              onClick={() => {
                setFlowType(type);
                const firstCat = categories.find((c) => c.flow_type === type);
                if (firstCat) handleCategorySelect(firstCat);
              }}
              className={`py-2 rounded-lg transition cursor-pointer ${
                flowType === type ? 'bg-white text-[#191F28] shadow-xs' : 'text-[#6B7684]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* 금액 입력 + 빠른 증감 칩 */}
        <div>
          <label className="text-xs font-medium text-[#6B7684]">금액 (원)</label>
          <input
            type="number"
            inputMode="numeric"
            required
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full mt-1 text-2xl font-bold tabular-nums text-[#191F28] border-b-2 border-[#E5E8EB] focus:border-[#3182F6] py-2 outline-none"
          />
          <div className="flex gap-2 mt-2">
            {[10000, 50000, 100000].map((v) => (
              <button
                type="button"
                key={v}
                onClick={() => addQuickAmount(v)}
                className="px-2.5 py-1 rounded-lg bg-[#F2F4F6] hover:bg-[#E5E8EB] text-xs font-medium text-[#4E5968] cursor-pointer"
              >
                +{v / 10000}만
              </button>
            ))}
          </div>
        </div>

        {/* 고정비 / 변동비 스위치 */}
        {flowType === 'EXPENSE' && (
          <div className="flex items-center justify-between bg-[#F7F8FA] p-3 rounded-xl">
            <span className="text-xs font-medium text-[#4E5968]">지출 성격</span>
            <div className="flex gap-1.5">
              {(['FIXED', 'VARIABLE'] as const).map((t) => (
                <button
                  type="button"
                  key={t}
                  onClick={() => setExpenseType(t)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    expenseType === t
                      ? 'bg-[#3182F6] text-white'
                      : 'bg-white text-[#6B7684] border border-[#E5E8EB]'
                  }`}
                >
                  {t === 'FIXED' ? '고정비' : '변동비'}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 카테고리 선택 */}
        {flowType !== 'TRANSFER' && (
          <div>
            <label className="text-xs font-medium text-[#6B7684]">카테고리</label>
            <div className="grid grid-cols-3 gap-2 mt-2">
              {filteredCategories.map((cat) => (
                <button
                  type="button"
                  key={cat.id}
                  onClick={() => handleCategorySelect(cat)}
                  className={`py-2 px-2 rounded-xl text-xs font-medium border transition truncate cursor-pointer ${
                    categoryId === cat.id
                      ? 'border-[#3182F6] bg-[#3182F6]/10 text-[#3182F6] font-semibold'
                      : 'border-[#ECEEF2] text-[#4E5968] hover:bg-[#F7F8FA]'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 계좌/결제수단 */}
        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="text-xs font-medium text-[#6B7684]">
              {flowType === 'TRANSFER' ? '출금 계좌' : '결제수단 / 계좌'}
            </label>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full mt-1 h-10 px-3 rounded-xl border border-[#E5E8EB] text-sm bg-white"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </div>

          {flowType === 'TRANSFER' && (
            <div>
              <label className="text-xs font-medium text-[#6B7684]">입금 계좌 / 결제할 카드</label>
              <select
                value={toAccountId}
                onChange={(e) => setToAccountId(e.target.value)}
                className="w-full mt-1 h-10 px-3 rounded-xl border border-[#E5E8EB] text-sm bg-white"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* 날짜 · 메모 · 반복 고정비 */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-medium text-[#6B7684]">날짜</label>
            <input
              type="date"
              value={transDate}
              onChange={(e) => setTransDate(e.target.value)}
              className="w-full mt-1 h-10 px-3 rounded-xl border border-[#E5E8EB] text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[#6B7684]">메모</label>
            <input
              type="text"
              placeholder="예: 아파트 관리비"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              className="w-full mt-1 h-10 px-3 rounded-xl border border-[#E5E8EB] text-sm"
            />
          </div>
        </div>

        {flowType === 'EXPENSE' && (
          <label className="flex items-center gap-2 text-xs text-[#4E5968] cursor-pointer">
            <input
              type="checkbox"
              checked={isRecurring}
              onChange={(e) => setIsRecurring(e.target.checked)}
              className="rounded accent-[#3182F6]"
            />
            매월 반복되는 고정비로 표시 (다음 달 일괄 불러오기 대상)
          </label>
        )}

        <button
          type="submit"
          disabled={saving}
          className="w-full h-12 rounded-xl bg-[#3182F6] hover:bg-[#1B64DA] text-white font-semibold text-sm transition disabled:opacity-50 cursor-pointer"
        >
          {saving ? '저장 중...' : '저장하기'}
        </button>
      </form>
    </div>
  );
}
