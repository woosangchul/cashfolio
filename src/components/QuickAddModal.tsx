'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, ImagePlus, Loader2, Sparkles, X } from 'lucide-react';
import { formatKRW } from '@/lib/format';
import type { Account, Category, ExpenseType, FlowType, Transaction } from '@/types/database';

type TransactionInput = Omit<Transaction, 'id' | 'household_id' | 'created_by' | 'creator'>;

interface Props {
  accounts: Account[];
  categories: Category[];
  editingTransaction?: Transaction | null;
  onClose: () => void;
  onSubmit: (payload: TransactionInput) => Promise<void>;
  onBatchSubmit?: (items: TransactionInput[]) => Promise<void>;
}

const FLOW_LABELS: Record<FlowType, string> = {
  EXPENSE: '지출',
  INCOME: '수입',
  TRANSFER: '이체',
};

export default function QuickAddModal({
  accounts,
  categories,
  editingTransaction = null,
  onClose,
  onSubmit,
  onBatchSubmit,
}: Props) {
  const isEditMode = Boolean(editingTransaction);
  const [flowType, setFlowType] = useState<FlowType>(editingTransaction?.flow_type ?? 'EXPENSE');
  const [amount, setAmount] = useState<string>(
    editingTransaction ? String(editingTransaction.amount) : ''
  );
  const [accountId, setAccountId] = useState<string>(
    editingTransaction?.account_id ?? accounts[0]?.id ?? ''
  );
  const [toAccountId, setToAccountId] = useState<string>(
    editingTransaction?.to_account_id ?? accounts[1]?.id ?? accounts[0]?.id ?? ''
  );
  const [categoryId, setCategoryId] = useState<string>(
    editingTransaction
      ? editingTransaction.category_id ?? ''
      : categories.find((c) => c.flow_type === 'EXPENSE')?.id ?? ''
  );
  const [expenseType, setExpenseType] = useState<ExpenseType>(
    editingTransaction?.expense_type ?? 'VARIABLE'
  );
  const [transDate, setTransDate] = useState<string>(
    () => editingTransaction?.trans_date ?? new Date().toISOString().slice(0, 10)
  );
  const [memo, setMemo] = useState<string>(editingTransaction?.memo ?? '');
  const [isRecurring, setIsRecurring] = useState<boolean>(
    editingTransaction?.is_recurring ?? false
  );
  const [saving, setSaving] = useState<boolean>(false);

  // Gemini 캡처 자동 인식/등록 상태
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [autoRegister, setAutoRegister] = useState<boolean>(true);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [registeredItems, setRegisteredItems] = useState<TransactionInput[] | null>(null);
  const [pendingBatchItems, setPendingBatchItems] = useState<TransactionInput[] | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const filteredCategories = categories.filter((c) => c.flow_type === flowType);

  const handleCategorySelect = (cat: Category) => {
    setCategoryId(cat.id);
    if (cat.default_expense_type) {
      setExpenseType(cat.default_expense_type);
      setIsRecurring(cat.default_expense_type === 'FIXED');
    }
  };

  const applySingleItemToForm = useCallback((item: TransactionInput) => {
    setFlowType(item.flow_type);
    setAmount(String(item.amount));
    setAccountId(item.account_id);
    if (item.to_account_id) {
      setToAccountId(item.to_account_id);
    }
    setCategoryId(item.category_id ?? '');
    setExpenseType(item.expense_type ?? 'VARIABLE');
    setTransDate(item.trans_date);
    setMemo(item.memo);
    setIsRecurring(item.is_recurring);
  }, []);

  const processCaptureFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('image/')) {
        setAiError('이미지 파일만 업로드할 수 있습니다.');
        return;
      }

      setAiError(null);
      setAiNotice(null);
      setRegisteredItems(null);
      setPendingBatchItems(null);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(file);
      });
      setAnalyzing(true);

      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append(
          'accounts',
          JSON.stringify(accounts.map((a) => ({ id: a.id, name: a.name, type: a.type })))
        );
        formData.append(
          'categories',
          JSON.stringify(
            categories.map((c) => ({
              id: c.id,
              name: c.name,
              flow_type: c.flow_type,
              default_expense_type: c.default_expense_type,
            }))
          )
        );
        formData.append('defaultDate', new Date().toISOString().slice(0, 10));

        const res = await fetch('/api/transactions/parse-image', {
          method: 'POST',
          body: formData,
        });
        const data = (await res.json()) as {
          transactions?: TransactionInput[];
          error?: string;
        };

        if (!res.ok) {
          throw new Error(data.error || '이미지 분석에 실패했습니다.');
        }

        const items = data.transactions ?? [];
        if (items.length === 0) {
          throw new Error('인식된 거래내역이 없습니다.');
        }

        if (autoRegister) {
          if (items.length === 1 || !onBatchSubmit) {
            for (const item of items) {
              await onSubmit(item);
            }
          } else {
            await onBatchSubmit(items);
          }
          setRegisteredItems(items);
        } else if (items.length === 1) {
          applySingleItemToForm(items[0]);
          setAiNotice('AI가 캡처 내용을 입력했습니다. 확인 후 저장하기를 눌러주세요.');
        } else {
          setPendingBatchItems(items);
          setAiNotice(`총 ${items.length}건의 거래가 인식되었습니다. 확인 후 일괄 등록하세요.`);
        }
      } catch (err) {
        setAiError(err instanceof Error ? err.message : '이미지 분석 중 오류가 발생했습니다.');
      } finally {
        setAnalyzing(false);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    },
    [accounts, applySingleItemToForm, autoRegister, categories, onBatchSubmit, onSubmit]
  );

  // 클립보드 이미지 붙여넣기 (Ctrl+V) 지원
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (isEditMode || analyzing || saving) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void processCaptureFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [analyzing, isEditMode, processCaptureFile, saving]);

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

  const handleBatchSave = async () => {
    if (!pendingBatchItems || pendingBatchItems.length === 0) return;
    setSaving(true);
    try {
      if (onBatchSubmit) {
        await onBatchSubmit(pendingBatchItems);
      } else {
        for (const item of pendingBatchItems) {
          await onSubmit(item);
        }
      }
      setRegisteredItems(pendingBatchItems);
      setPendingBatchItems(null);
      setAiNotice(null);
    } finally {
      setSaving(false);
    }
  };

  const resetCaptureState = () => {
    setRegisteredItems(null);
    setPendingBatchItems(null);
    setAiError(null);
    setAiNotice(null);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  };

  const getAccountName = (id: string | null) =>
    accounts.find((a) => a.id === id)?.name ?? '-';
  const getCategoryName = (id: string | null, ft: FlowType) =>
    ft === 'TRANSFER' ? '이체' : categories.find((c) => c.id === id)?.name ?? '미분류';

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end md:items-center justify-center">
      <form
        onSubmit={handleSave}
        className="w-full md:max-w-md bg-white rounded-t-3xl md:rounded-3xl p-6 max-h-[92vh] overflow-y-auto space-y-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#191F28]">
            {isEditMode ? '거래 수정' : '거래 입력'}
          </h2>
          <button type="button" onClick={onClose} className="p-1 text-[#8B95A1] hover:text-[#191F28] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Gemini AI 캡처 이미지 자동 등록 영역 */}
        {!isEditMode && (
        <div className="rounded-2xl border border-[#ECEEF2] bg-[#F7F8FA] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold text-[#191F28]">
              <Sparkles className="w-3.5 h-3.5 text-[#3182F6]" />
              이체·결제 캡처 AI 자동 등록
            </span>
            <label className="flex items-center gap-1.5 text-[11px] font-medium text-[#4E5968] cursor-pointer">
              <input
                type="checkbox"
                checked={autoRegister}
                onChange={(e) => setAutoRegister(e.target.checked)}
                className="rounded accent-[#3182F6]"
              />
              인식 즉시 자동 등록
            </label>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void processCaptureFile(file);
            }}
          />

          <div
            role="button"
            tabIndex={0}
            onClick={() => !analyzing && fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !analyzing) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void processCaptureFile(file);
            }}
            className={`rounded-xl border border-dashed px-3 py-3 flex items-center gap-3 transition cursor-pointer ${
              isDragging
                ? 'border-[#3182F6] bg-[#3182F6]/10'
                : 'border-[#D1D6DB] bg-white hover:border-[#3182F6]'
            }`}
          >
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="업로드된 캡처 미리보기"
                className="w-11 h-11 rounded-lg object-cover border border-[#ECEEF2] shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-[#3182F6]/10 text-[#3182F6] flex items-center justify-center shrink-0">
                {analyzing ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <ImagePlus className="w-5 h-5" />
                )}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[#191F28] flex items-center gap-1.5">
                {analyzing && previewUrl && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3182F6]" />}
                {analyzing
                  ? 'Gemini AI가 이미지를 분석 중입니다...'
                  : '이체내역·영수증 캡처 올리기 (또는 Ctrl+V)'}
              </p>
              <p className="text-[11px] text-[#8B95A1] mt-0.5 truncate">
                토스·카카오뱅크·카드 결제내역 캡처를 올리면 자동으로 인식합니다.
              </p>
            </div>
          </div>

          {aiError && (
            <div className="px-3 py-2 rounded-xl bg-[#F04452]/10 text-[11px] font-medium text-[#F04452] leading-relaxed">
              {aiError}
            </div>
          )}

          {aiNotice && (
            <div className="px-3 py-2 rounded-xl bg-[#3182F6]/10 text-[11px] font-medium text-[#1B64DA] leading-relaxed">
              {aiNotice}
            </div>
          )}

          {/* 수동 확인 모드에서 다건 인식된 경우 일괄 등록 리스트 */}
          {pendingBatchItems && pendingBatchItems.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="max-h-40 overflow-y-auto divide-y divide-[#F2F4F6] rounded-xl bg-white border border-[#ECEEF2]">
                {pendingBatchItems.map((item, idx) => (
                  <div key={idx} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#191F28] truncate">
                        {item.memo || getCategoryName(item.category_id, item.flow_type)}
                      </p>
                      <p className="text-[11px] text-[#8B95A1]">
                        {item.trans_date} · {FLOW_LABELS[item.flow_type]} · {getAccountName(item.account_id)}
                      </p>
                    </div>
                    <span className="font-bold tabular-nums shrink-0 text-[#191F28]">
                      {formatKRW(item.amount)}
                    </span>
                  </div>
                ))}
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={handleBatchSave}
                className="w-full h-10 rounded-xl bg-[#3182F6] hover:bg-[#1B64DA] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {saving ? '등록 중...' : `${pendingBatchItems.length}건 일괄 등록하기`}
              </button>
            </div>
          )}

          {/* 자동 등록 완료 요약 카드 */}
          {registeredItems && registeredItems.length > 0 && (
            <div className="rounded-xl bg-white border border-[#3182F6]/30 p-3 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#1B64DA]">
                <CheckCircle2 className="w-4 h-4 text-[#3182F6]" />
                총 {registeredItems.length}건이 자동 등록되었습니다
              </div>
              <div className="max-h-40 overflow-y-auto divide-y divide-[#F2F4F6]">
                {registeredItems.map((item, idx) => (
                  <div key={idx} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#191F28] truncate">
                        {item.memo || getCategoryName(item.category_id, item.flow_type)}
                      </p>
                      <p className="text-[11px] text-[#8B95A1]">
                        {item.trans_date} · {FLOW_LABELS[item.flow_type]} · {getCategoryName(item.category_id, item.flow_type)} · {getAccountName(item.account_id)}
                        {item.flow_type === 'TRANSFER' && item.to_account_id
                          ? ` → ${getAccountName(item.to_account_id)}`
                          : ''}
                      </p>
                    </div>
                    <span className="font-bold tabular-nums shrink-0 text-[#191F28]">
                      {item.flow_type === 'INCOME' ? '+' : item.flow_type === 'EXPENSE' ? '-' : ''}
                      {formatKRW(item.amount)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={resetCaptureState}
                  className="h-9 rounded-lg bg-[#F2F4F6] hover:bg-[#E5E8EB] text-xs font-semibold text-[#333D4B] cursor-pointer"
                >
                  다른 캡처 올리기
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 rounded-lg bg-[#3182F6] hover:bg-[#1B64DA] text-xs font-semibold text-white cursor-pointer"
                >
                  완료 (닫기)
                </button>
              </div>
            </div>
          )}
        </div>
        )}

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
          disabled={saving || analyzing}
          className="w-full h-12 rounded-xl bg-[#3182F6] hover:bg-[#1B64DA] text-white font-semibold text-sm transition disabled:opacity-50 cursor-pointer"
        >
          {saving ? '저장 중...' : isEditMode ? '수정 저장' : '저장하기'}
        </button>
      </form>
    </div>
  );
}
