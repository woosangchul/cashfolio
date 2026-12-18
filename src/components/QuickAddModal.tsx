'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Car,
  CheckCircle2,
  Home,
  ImagePlus,
  Loader2,
  MoreHorizontal,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import { formatCompactKRW, formatKRW } from '@/lib/format';
import type { Account, Category, ExpenseType, FlowType, Transaction } from '@/types/database';

type TransactionInput = Omit<Transaction, 'id' | 'household_id' | 'created_by' | 'creator'>;

interface Props {
  accounts: Account[];
  categories: Category[];
  editingTransaction?: Transaction | null;
  remainingBudget?: number;
  onClose: () => void;
  onSubmit: (payload: TransactionInput) => Promise<void>;
  onBatchSubmit?: (items: TransactionInput[]) => Promise<void>;
  onDelete?: () => Promise<void>;
}

const FLOW_LABELS: Record<FlowType, string> = {
  EXPENSE: '지출',
  INCOME: '수입',
  TRANSFER: '이체',
};

function getCategoryIcon(name: string) {
  if (/식비|외식|카페|음식/.test(name)) return Utensils;
  if (/생활|쇼핑|의류|마트/.test(name)) return ShoppingBag;
  if (/교통|차량|주유|대중/.test(name)) return Car;
  if (/주거|관리|월세|공과/.test(name)) return Home;
  if (/보험|세금|의료|건강/.test(name)) return ShieldCheck;
  if (/급여|소득|배당|이자/.test(name)) return Wallet;
  return MoreHorizontal;
}

export default function QuickAddModal({
  accounts,
  categories,
  editingTransaction = null,
  remainingBudget,
  onClose,
  onSubmit,
  onBatchSubmit,
  onDelete,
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
  const [showAiPanel, setShowAiPanel] = useState<boolean>(false);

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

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

      setShowAiPanel(true);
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

  const numericAmount = Number(amount.replace(/[^0-9]/g, '')) || 0;
  const formattedAmountDisplay = numericAmount > 0 ? numericAmount.toLocaleString('ko-KR') : '';

  const addQuickAmount = (delta: number) => {
    setAmount(String(numericAmount + delta));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!numericAmount || numericAmount <= 0 || !accountId) return;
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
        amount: numericAmount,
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
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-add-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-[#181C23]/40 backdrop-blur-[2px] flex items-end md:items-center justify-center md:p-5"
    >
      <form
        onSubmit={handleSave}
        className="w-full max-w-[430px] md:max-w-[480px] bg-white rounded-t-[24px] md:rounded-[24px] px-5 md:p-6 pt-3 pb-6 max-h-[92vh] overflow-y-auto shadow-xl flex flex-col gap-4 md:gap-5"
      >
        {/* Mobile Drag Handle */}
        <div className="md:hidden w-10 h-1 rounded-full bg-[#E5E8EB] mx-auto shrink-0" aria-hidden="true" />

        {/* Modal Header */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h1 id="quick-add-modal-title" className="text-[17px] font-bold text-[#181C23]">
              {isEditMode ? '내역 수정하기' : '내역 빠르게 쓰기'}
            </h1>
            <p className="hidden md:block text-[13px] text-[#4E5968]">
              금액과 카테고리만 고르면 바로 기록돼요
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {!isEditMode && (
              <button
                type="button"
                onClick={() => setShowAiPanel((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                  showAiPanel
                    ? 'bg-[#E8F3FF] text-[#0059B9]'
                    : 'bg-[#F7F8FA] text-[#4E5968] hover:text-[#181C23]'
                }`}
                title="이체·결제 캡처 AI 자동 등록"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#3182F6]" />
                <span>캡처 인식</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white text-[#4E5968] hover:bg-[#ECEDF7] hover:text-[#181C23] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Gemini AI 캡처 이미지 자동 등록 영역 (토글/드롭) */}
        {!isEditMode && showAiPanel && (
          <div className="rounded-[16px] border border-[#E5E8EB] bg-[#F7F8FA] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-[#181C23]">
                <Sparkles className="w-3.5 h-3.5 text-[#3182F6]" />
                이체·결제 캡처 AI 자동 등록
              </span>
              <label className="flex items-center gap-1.5 text-[11px] font-medium text-[#4E5968] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoRegister}
                  onChange={(e) => setAutoRegister(e.target.checked)}
                  className="rounded accent-[#0059B9]"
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
              className={`rounded-[12px] border border-dashed px-3 py-3 flex items-center gap-3 transition cursor-pointer ${
                isDragging
                  ? 'border-[#3182F6] bg-[#E8F3FF]'
                  : 'border-[#D8D9E3] bg-white hover:border-[#3182F6]'
              }`}
            >
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="업로드된 캡처 미리보기"
                  className="w-11 h-11 rounded-[8px] object-cover border border-[#E5E8EB] shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-[12px] bg-[#E8F3FF] text-[#0059B9] flex items-center justify-center shrink-0">
                  {analyzing ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <ImagePlus className="w-5 h-5" />
                  )}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#181C23] flex items-center gap-1.5">
                  {analyzing && previewUrl && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3182F6]" />}
                  {analyzing
                    ? 'Gemini AI가 이미지를 분석 중입니다...'
                    : '이체내역·영수증 캡처 올리기 (또는 Ctrl+V)'}
                </p>
                <p className="text-[11px] text-[#858E9A] mt-0.5 truncate">
                  토스·카카오뱅크·카드 결제내역 캡처를 올리면 자동으로 인식합니다.
                </p>
              </div>
            </div>

            {aiError && (
              <div className="px-3 py-2 rounded-[12px] bg-[#FFF0F1] text-[11px] font-medium text-[#C93945] leading-relaxed">
                {aiError}
              </div>
            )}

            {aiNotice && (
              <div className="px-3 py-2 rounded-[12px] bg-[#E8F3FF] text-[11px] font-medium text-[#0059B9] leading-relaxed">
                {aiNotice}
              </div>
            )}

            {pendingBatchItems && pendingBatchItems.length > 0 && (
              <div className="space-y-2 pt-1">
                <div className="max-h-40 overflow-y-auto divide-y divide-[#E5E8EB] rounded-[12px] bg-white border border-[#E5E8EB]">
                  {pendingBatchItems.map((item, idx) => (
                    <div key={idx} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#181C23] truncate">
                          {item.memo || getCategoryName(item.category_id, item.flow_type)}
                        </p>
                        <p className="text-[11px] text-[#858E9A]">
                          {item.trans_date} · {FLOW_LABELS[item.flow_type]} · {getAccountName(item.account_id)}
                        </p>
                      </div>
                      <span className="font-bold tabular-nums shrink-0 text-[#181C23]">
                        {formatKRW(item.amount)}
                      </span>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleBatchSave}
                  className="w-full h-10 rounded-[12px] bg-[#0059B9] hover:bg-[#1071E5] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saving ? '등록 중...' : `${pendingBatchItems.length}건 일괄 등록하기`}
                </button>
              </div>
            )}

            {registeredItems && registeredItems.length > 0 && (
              <div className="rounded-[12px] bg-white border border-[#3182F6]/30 p-3 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0059B9]">
                  <CheckCircle2 className="w-4 h-4 text-[#3182F6]" />
                  총 {registeredItems.length}건이 자동 등록되었습니다
                </div>
                <div className="max-h-40 overflow-y-auto divide-y divide-[#E5E8EB]">
                  {registeredItems.map((item, idx) => (
                    <div key={idx} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#181C23] truncate">
                          {item.memo || getCategoryName(item.category_id, item.flow_type)}
                        </p>
                        <p className="text-[11px] text-[#858E9A]">
                          {item.trans_date} · {FLOW_LABELS[item.flow_type]} · {getCategoryName(item.category_id, item.flow_type)} · {getAccountName(item.account_id)}
                          {item.flow_type === 'TRANSFER' && item.to_account_id
                            ? ` → ${getAccountName(item.to_account_id)}`
                            : ''}
                        </p>
                      </div>
                      <span className="font-bold tabular-nums shrink-0 text-[#181C23]">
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
                    className="h-9 rounded-[8px] bg-[#F7F8FA] hover:bg-[#ECEDF7] text-xs font-semibold text-[#4E5968] cursor-pointer"
                  >
                    다른 캡처 올리기
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="h-9 rounded-[8px] bg-[#0059B9] hover:bg-[#1071E5] text-xs font-semibold text-white cursor-pointer"
                  >
                    완료 (닫기)
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Transaction Type Segmented Control */}
        <div role="tablist" aria-label="거래 유형" className="grid grid-cols-3 p-1 rounded-[12px] bg-[#F7F8FA] gap-1">
          {([
            ['EXPENSE', '지출'],
            ['INCOME', '수입'],
            ['TRANSFER', '이체'],
          ] as [FlowType, string][]).map(([type, label]) => {
            const active = flowType === type;
            return (
              <button
                type="button"
                role="tab"
                aria-selected={active}
                key={type}
                onClick={() => {
                  setFlowType(type);
                  const firstCat = categories.find((c) => c.flow_type === type);
                  if (firstCat) handleCategorySelect(firstCat);
                }}
                className={`py-2 rounded-[8px] text-[13px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-[#181C23] shadow-xs'
                    : 'text-[#4E5968] hover:text-[#181C23]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Hero Amount Input */}
        <section aria-label="금액 입력" className="bg-[#F7F8FA] rounded-[16px] p-4 md:p-5 flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="quick-amount-input" className="text-[12px] font-medium text-[#4E5968]">
              금액
            </label>
            {flowType === 'EXPENSE' && typeof remainingBudget === 'number' && (
              <span className="text-[12px] font-medium text-[#0059B9] tabular-nums">
                <span className="md:hidden">예산 {formatCompactKRW(remainingBudget, { omitWon: true })} 남음</span>
                <span className="hidden md:inline">이번 달 남은 예산 {formatKRW(remainingBudget)}</span>
              </span>
            )}
          </div>

          <div className="flex items-baseline gap-1">
            <input
              id="quick-amount-input"
              type="text"
              inputMode="numeric"
              required
              placeholder="0"
              value={formattedAmountDisplay}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ''))}
              className="w-full bg-transparent border-0 p-0 font-display text-[28px] md:text-[36px] leading-[36px] md:leading-[44px] font-extrabold text-[#181C23] tabular-nums focus:outline-none focus:ring-0"
              autoFocus={!isEditMode}
            />
            <span className="font-display text-[17px] md:text-[20px] font-bold text-[#181C23] shrink-0">
              원
            </span>
          </div>

          <div className="flex items-center gap-2">
            {[10000, 50000, 100000].map((v) => (
              <button
                type="button"
                key={v}
                onClick={() => addQuickAmount(v)}
                className="px-3 py-1 rounded-full bg-white text-[#4E5968] hover:text-[#0059B9] text-[12px] font-medium tabular-nums transition-colors cursor-pointer"
              >
                +{v / 10000}만
              </button>
            ))}
          </div>
        </section>

        {/* Category Selector */}
        {flowType !== 'TRANSFER' && (
          <section aria-label="카테고리 선택" className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[#181C23]">카테고리</span>
              {flowType === 'EXPENSE' && (
                <div className="inline-flex items-center gap-1 p-0.5 rounded-full bg-[#F7F8FA]">
                  {(['VARIABLE', 'FIXED'] as const).map((t) => (
                    <button
                      type="button"
                      key={t}
                      onClick={() => setExpenseType(t)}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                        expenseType === t
                          ? 'bg-white text-[#0059B9] shadow-xs'
                          : 'text-[#4E5968]'
                      }`}
                    >
                      {t === 'FIXED' ? '고정비' : '변동비'}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {filteredCategories.map((cat) => {
                const active = categoryId === cat.id;
                const Icon = getCategoryIcon(cat.name);
                return (
                  <button
                    type="button"
                    key={cat.id}
                    aria-pressed={active}
                    onClick={() => handleCategorySelect(cat)}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-[12px] text-[12px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#E8F3FF] text-[#0059B9] border border-[#3182F6] font-semibold'
                        : 'bg-[#F7F8FA] text-[#4E5968] border border-transparent hover:text-[#181C23]'
                    }`}
                  >
                    <Icon className="hidden md:block w-[16px] h-[16px] shrink-0" />
                    <span className="truncate">{cat.name}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Account, Date & Memo */}
        <section aria-label="결제 수단 및 메모" className="flex flex-col gap-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="payment-select" className="text-[12px] font-medium text-[#4E5968]">
                {flowType === 'TRANSFER' ? '출금 계좌' : '결제 수단'}
              </label>
              <select
                id="payment-select"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="rounded-[12px] bg-[#F7F8FA] border-0 text-[14px] text-[#181C23] py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            {flowType === 'TRANSFER' ? (
              <div className="flex flex-col gap-1">
                <label htmlFor="to-account-select" className="text-[12px] font-medium text-[#4E5968]">
                  입금 계좌 / 카드
                </label>
                <select
                  id="to-account-select"
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  className="rounded-[12px] bg-[#F7F8FA] border-0 text-[14px] text-[#181C23] py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                <label htmlFor="date-input" className="text-[12px] font-medium text-[#4E5968]">
                  날짜
                </label>
                <input
                  id="date-input"
                  type="date"
                  value={transDate}
                  onChange={(e) => setTransDate(e.target.value)}
                  className="rounded-[12px] bg-[#F7F8FA] border-0 text-[14px] text-[#181C23] py-2.5 px-3 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                />
              </div>
            )}
          </div>

          {flowType === 'TRANSFER' && (
            <div className="flex flex-col gap-1">
              <label htmlFor="transfer-date-input" className="text-[12px] font-medium text-[#4E5968]">
                날짜
              </label>
              <input
                id="transfer-date-input"
                type="date"
                value={transDate}
                onChange={(e) => setTransDate(e.target.value)}
                className="rounded-[12px] bg-[#F7F8FA] border-0 text-[14px] text-[#181C23] py-2.5 px-3 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
              />
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label htmlFor="memo-input" className="text-[12px] font-medium text-[#4E5968]">
              메모
            </label>
            <input
              id="memo-input"
              type="text"
              placeholder="예: 마켓컬리 장보기, 점심 식사"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              className="rounded-[12px] bg-[#F7F8FA] border-0 text-[14px] text-[#181C23] py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
            />
          </div>

          {flowType === 'EXPENSE' && (
            <label className="flex items-center gap-2 text-[12px] text-[#4E5968] cursor-pointer">
              <input
                type="checkbox"
                checked={isRecurring}
                onChange={(e) => setIsRecurring(e.target.checked)}
                className="rounded accent-[#0059B9]"
              />
              매월 반복되는 고정 지출로 등록 (다음 달 자동 불러오기 대상)
            </label>
          )}
        </section>

        {/* Footer Actions */}
        <footer className="flex items-center gap-3 pt-1">
          {isEditMode && onDelete && (
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                if (!confirm('이 거래를 삭제할까요?')) return;
                setSaving(true);
                try {
                  await onDelete();
                  onClose();
                } finally {
                  setSaving(false);
                }
              }}
              className="px-4 py-3 rounded-[12px] bg-[#FFF0F1] text-[#C93945] hover:bg-[#FFE0E3] text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              삭제
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="hidden md:inline-flex px-5 py-3 rounded-[12px] bg-[#F7F8FA] text-[#4E5968] hover:bg-[#ECEDF7] text-[13px] font-semibold transition-colors cursor-pointer"
          >
            취소
          </button>
          <button
            type="submit"
            disabled={saving || analyzing || numericAmount <= 0}
            className="flex-1 py-3 rounded-[12px] bg-[#0059B9] hover:bg-[#1071E5] text-white text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3182F6]"
          >
            {saving ? '저장 중...' : isEditMode ? '내역 수정하기' : '내역 저장하기'}
          </button>
        </footer>
      </form>
    </div>
  );
}
