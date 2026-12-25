'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  Home,
  ImagePlus,
  Loader2,
  MoreHorizontal,
  Pencil,
  ReceiptText,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import { formatKRW } from '@/lib/format';
import type { Account, Category, ExpenseType, FlowType, SavingsGoal, Transaction } from '@/types/database';
import { getBackdropCloseProps } from '@/lib/modalBackdrop';

type TransactionInput = Omit<Transaction, 'id' | 'household_id' | 'created_by' | 'creator'>;

type PendingItem = TransactionInput & {
  _key: string;
  selected: boolean;
  /** 메모(선택) - 등록 시 내역명 뒤에 붙여 저장 */
  _note?: string;
  /** AI 인식 원본 (수정 화면 상단 표시용) */
  _original: { memo: string; amount: number; trans_date: string };
};

interface Props {
  accounts: Account[];
  categories: Category[];
  savingsGoals?: SavingsGoal[];
  editingTransaction?: Transaction | null;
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

const MERCHANT_RULES_KEY = 'quickadd_merchant_category_rules';

function normalizeMerchant(name: string): string {
  return name.replace(/\s+/g, '').toLowerCase();
}

function loadMerchantRules(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(MERCHANT_RULES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveMerchantRule(merchant: string, categoryId: string | null) {
  const key = normalizeMerchant(merchant);
  if (!key) return;
  const rules = loadMerchantRules();
  if (categoryId) rules[key] = categoryId;
  else delete rules[key];
  try {
    window.localStorage.setItem(MERCHANT_RULES_KEY, JSON.stringify(rules));
  } catch {
    // 저장 실패는 무시
  }
}

function getCategoryIcon(name: string) {
  if (/식비|외식|카페|음식/.test(name)) return Utensils;
  if (/생활|쇼핑|의류|마트/.test(name)) return ShoppingBag;
  if (/교통|차량|주유|대중/.test(name)) return Car;
  if (/주거|관리|월세|공과/.test(name)) return Home;
  if (/보험|세금|의료|건강/.test(name)) return ShieldCheck;
  if (/급여|소득|배당|이자/.test(name)) return Wallet;
  return MoreHorizontal;
}

function getCategoryTone(name: string): string {
  if (/보험|세금|의료|건강/.test(name)) return 'bg-[#E8F3FF] text-[#0059B9]';
  if (/대출|상환|이자|금융/.test(name)) return 'bg-[#FFF4E5] text-[#B45309]';
  if (/식비|외식|카페|음식/.test(name)) return 'bg-[#E8F7F0] text-[#027E4D]';
  if (/급여|소득|배당/.test(name)) return 'bg-[#FFF0F1] text-[#C93945]';
  return 'bg-[#F2F4F6] text-[#4E5968]';
}

function formatCategoryLabel(name: string): string {
  return name.replace(/\s*\/\s*/g, ' · ');
}

function formatDotDate(date: string): string {
  return date.replace(/-/g, '.');
}

function stripPending(item: PendingItem): TransactionInput {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { _key, selected, _note, _original, ...rest } = item;
  const note = (_note ?? '').trim();
  return { ...rest, memo: note ? `${rest.memo} · ${note}` : rest.memo };
}

/** 원형 체크박스 (목록 선택 · 옵션 토글 공용) */
function RoundCheck({
  checked,
  onToggle,
  label,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`w-5 h-5 rounded-full shrink-0 inline-flex items-center justify-center transition-colors cursor-pointer ${
        checked ? 'bg-[#0059B9] text-white' : 'bg-white border-[1.5px] border-[#C9CED6] hover:border-[#3182F6]'
      }`}
    >
      {checked && <Check className="w-3 h-3" strokeWidth={3} />}
    </button>
  );
}

export default function QuickAddModal({
  accounts,
  categories,
  savingsGoals = [],
  editingTransaction = null,
  onClose,
  onSubmit,
  onBatchSubmit,
  onDelete,
}: Props) {
  const isEditMode = Boolean(editingTransaction);
  const [showAiPanel, setShowAiPanel] = useState<boolean>(false);

  // 직접 입력 폼 상태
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

  // AI 캡처 인식 상태
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [pendingItems, setPendingItems] = useState<PendingItem[] | null>(null);
  const [registeredItems, setRegisteredItems] = useState<TransactionInput[] | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [merchant, setMerchant] = useState<string>('');
  const [rememberRule, setRememberRule] = useState<boolean>(false);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);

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
  const activeSavingsGoals = useMemo(
    () => savingsGoals.filter((g) => g.status !== 'DONE'),
    [savingsGoals]
  );
  const goalByAccountId = useMemo(
    () => new Map(activeSavingsGoals.map((g) => [g.account_id, g])),
    [activeSavingsGoals]
  );

  const handleCategorySelect = (cat: Category) => {
    setCategoryId(cat.id);
    if (cat.default_expense_type) {
      setExpenseType(cat.default_expense_type);
      setIsRecurring(cat.default_expense_type === 'FIXED');
    }
  };

  const submitItems = useCallback(
    async (items: TransactionInput[]) => {
      if (items.length === 1 || !onBatchSubmit) {
        for (const item of items) {
          await onSubmit(item);
        }
      } else {
        await onBatchSubmit(items);
      }
    },
    [onBatchSubmit, onSubmit]
  );

  const processCaptureFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('image/')) {
        setAiError('이미지 파일만 업로드할 수 있습니다.');
        return;
      }

      setShowAiPanel(true);
      setAiError(null);
      setRegisteredItems(null);
      setPendingItems(null);
      setEditingKey(null);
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

        const stamp = Date.now();
        const rules = loadMerchantRules();
        setPendingItems(
          items.map((item, idx) => {
            const ruleCatId = rules[normalizeMerchant(item.memo || '')];
            const ruleCat = ruleCatId
              ? categories.find((c) => c.id === ruleCatId && c.flow_type === item.flow_type)
              : undefined;
            return {
              ...item,
              ...(ruleCat
                ? {
                    category_id: ruleCat.id,
                    ...(ruleCat.default_expense_type
                      ? {
                          expense_type: ruleCat.default_expense_type,
                          is_recurring: ruleCat.default_expense_type === 'FIXED',
                        }
                      : {}),
                  }
                : {}),
              _key: `${stamp}_${idx}`,
              selected: true,
              _original: { memo: item.memo, amount: item.amount, trans_date: item.trans_date },
            };
          })
        );
      } catch (err) {
        setAiError(err instanceof Error ? err.message : '이미지 분석 중 오류가 발생했습니다.');
      } finally {
        setAnalyzing(false);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    },
    [accounts, categories]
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
    if (editingKey) {
      completeEditPending();
      return;
    }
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

  // 인식 목록 편집
  const updatePending = (key: string, patch: Partial<PendingItem>) => {
    setPendingItems((prev) =>
      prev ? prev.map((item) => (item._key === key ? { ...item, ...patch } : item)) : prev
    );
  };

  const handlePendingCategory = (key: string, catId: string) => {
    const cat = categories.find((c) => c.id === catId);
    updatePending(key, {
      category_id: catId || null,
      ...(cat?.default_expense_type
        ? {
            expense_type: cat.default_expense_type,
            is_recurring: cat.default_expense_type === 'FIXED',
          }
        : {}),
    });
  };

  const selectedItems = useMemo(
    () => (pendingItems ?? []).filter((item) => item.selected),
    [pendingItems]
  );
  const selectedTotal = selectedItems.reduce((s, item) => s + item.amount, 0);

  // 인식된 내역 수정: 기존 입력 폼에 불러와 편집
  const editingItem = editingKey
    ? (pendingItems ?? []).find((item) => item._key === editingKey) ?? null
    : null;

  const exitEditPending = () => {
    setEditingKey(null);
    setAmount('');
    setMerchant('');
    setMemo('');
    setRememberRule(false);
    scrollAreaRef.current?.scrollTo({ top: 0 });
  };

  const startEditPending = (item: PendingItem) => {
    setFlowType(item.flow_type);
    setAmount(String(item.amount));
    setAccountId(item.account_id);
    if (item.to_account_id) setToAccountId(item.to_account_id);
    setCategoryId(item.category_id ?? '');
    setExpenseType(item.expense_type ?? 'VARIABLE');
    setIsRecurring(item.is_recurring);
    setTransDate(item.trans_date);
    setMerchant(item.memo ?? '');
    setMemo(item._note ?? '');
    const rules = loadMerchantRules();
    setRememberRule(Boolean(item.memo && rules[normalizeMerchant(item.memo)]));
    setEditingKey(item._key);
    scrollAreaRef.current?.scrollTo({ top: 0 });
  };

  const completeEditPending = () => {
    if (!editingKey) return;
    if (numericAmount <= 0 || !accountId) return;
    if (flowType === 'TRANSFER' && accountId === toAccountId) {
      alert('출금 계좌와 입금 계좌가 동일합니다.');
      return;
    }

    const name = merchant.trim();
    const nextCategoryId = flowType === 'TRANSFER' ? null : categoryId || null;
    const nextExpenseType = flowType === 'EXPENSE' ? expenseType : null;
    const applyRule = rememberRule && Boolean(name) && flowType !== 'TRANSFER' && Boolean(nextCategoryId);
    if (applyRule) saveMerchantRule(name, nextCategoryId);
    const ruleKey = normalizeMerchant(name);

    setPendingItems((prev) =>
      prev
        ? prev.map((item) => {
            if (item._key === editingKey) {
              return {
                ...item,
                flow_type: flowType,
                amount: numericAmount,
                account_id: accountId,
                to_account_id: flowType === 'TRANSFER' ? toAccountId : null,
                category_id: nextCategoryId,
                expense_type: nextExpenseType,
                is_recurring: flowType === 'EXPENSE' ? isRecurring : false,
                trans_date: transDate,
                memo: name,
                _note: memo.trim(),
                selected: true,
              };
            }
            // 같은 거래처의 다른 인식 내역에도 즉시 적용
            if (applyRule && item.flow_type === flowType && normalizeMerchant(item.memo || '') === ruleKey) {
              return { ...item, category_id: nextCategoryId, expense_type: nextExpenseType };
            }
            return item;
          })
        : prev
    );
    exitEditPending();
  };

  const excludeEditingPending = () => {
    if (editingKey) updatePending(editingKey, { selected: false });
    exitEditPending();
  };

  const handleBatchSave = async () => {
    if (selectedItems.length === 0) return;
    setSaving(true);
    try {
      const payload = selectedItems.map(stripPending);
      await submitItems(payload);
      setRegisteredItems(payload);
      setPendingItems(null);
      setEditingKey(null);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : '등록 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const openFilePicker = () => {
    if (!analyzing) fileInputRef.current?.click();
  };

  const getAccountName = (id: string | null) =>
    accounts.find((a) => a.id === id)?.name ?? '-';
  const getCategoryName = (id: string | null, ft: FlowType) =>
    ft === 'TRANSFER' ? '이체' : categories.find((c) => c.id === id)?.name ?? '미분류';

  const showAiMode = !isEditMode && showAiPanel;
  const isEditingPending = showAiMode && Boolean(editingItem);
  const hasAiResult = showAiMode && Boolean(pendingItems || registeredItems || analyzing);
  const showForm = !hasAiResult || isEditingPending;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-add-modal-title"
      {...getBackdropCloseProps(onClose)}
      className="fixed inset-0 z-50 bg-[#181C23]/40 backdrop-blur-[2px] flex items-end md:items-center justify-center md:p-5"
    >
      <form
        onSubmit={handleSave}
        className="w-full max-w-[430px] md:max-w-[480px] bg-white rounded-t-[24px] md:rounded-[24px] max-h-[92vh] shadow-xl flex flex-col overflow-hidden"
      >
        <div ref={scrollAreaRef} className="flex-1 min-h-0 overflow-y-auto px-5 md:px-6 pt-3 md:pt-6 pb-4 flex flex-col gap-4">
          {/* Mobile Drag Handle */}
          <div className="md:hidden w-10 h-1 rounded-full bg-[#E5E8EB] mx-auto shrink-0" aria-hidden="true" />

          {/* Header */}
          {isEditingPending ? (
            <header className="flex items-center justify-between gap-2 -mx-1.5">
              <div className="flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  onClick={exitEditPending}
                  aria-label="인식 목록으로 돌아가기"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-full text-[#181C23] hover:bg-[#F2F4F6] transition-colors cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <h1 id="quick-add-modal-title" className="text-[17px] font-bold text-[#181C23] truncate">
                  인식된 내역 수정
                </h1>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="닫기"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full text-[#4E5968] hover:bg-[#F2F4F6] hover:text-[#181C23] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </header>
          ) : (
          <header className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1 min-w-0">
              <h1 id="quick-add-modal-title" className="text-[17px] font-bold text-[#181C23]">
                {isEditMode ? '내역 수정하기' : '내역 빠르게 쓰기'}
              </h1>
              <p className="text-[12px] md:text-[13px] text-[#4E5968]">
                {isEditMode
                  ? '금액과 카테고리를 수정한 뒤 저장하세요'
                  : '금액과 카테고리만 고르면 바로 기록돼요'}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0 -mr-1.5">
              {!isEditMode && (
                <button
                  type="button"
                  onClick={() => setShowAiPanel((v) => !v)}
                  aria-pressed={showAiPanel}
                  title="이체·결제 캡처를 올리면 AI가 자동으로 입력합니다 (Ctrl+V)"
                  className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-full text-[12px] font-semibold transition-colors cursor-pointer ${
                    showAiPanel
                      ? 'bg-[#0059B9] text-white'
                      : 'bg-[#E8F3FF] text-[#0059B9] hover:bg-[#D4E7FF]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>캡처 인식</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="닫기"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full text-[#4E5968] hover:bg-[#F2F4F6] hover:text-[#181C23] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </header>
          )}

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

          {/* ============ AI 캡처 인식 ============ */}
          {showAiMode && !isEditingPending && (
            <>
              {/* 캡처 상태 카드 / 업로드 영역 */}
              {pendingItems || registeredItems ? (
                <div className="rounded-[16px] bg-[#F2F7FF] px-4 py-3.5 flex items-center gap-3">
                  {previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={previewUrl}
                      alt="업로드된 캡처 미리보기"
                      className="w-10 h-10 rounded-[10px] object-cover border border-[#DCE7F7] shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-[10px] bg-white text-[#0059B9] flex items-center justify-center shrink-0">
                      <ReceiptText className="w-5 h-5" />
                    </div>
                  )}
                  <div className="flex flex-col min-w-0 flex-1">
                    <span className="text-[14px] font-bold text-[#181C23] truncate">
                      이체·결제내역 캡처 1장
                    </span>
                    <span className="text-[12px] text-[#4E5968] truncate">
                      {registeredItems ? (
                        <>
                          <span className="text-[#0059B9] font-semibold">{registeredItems.length}건 등록 완료</span>
                        </>
                      ) : (
                        <>
                          {pendingItems?.length}건 자동 인식 · 카테고리{' '}
                          <span className="text-[#0059B9] font-semibold">자동 매칭 완료</span>
                        </>
                      )}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={openFilePicker}
                    className="h-8 px-3 rounded-[10px] bg-white border border-[#E5E8EB] hover:border-[#3182F6] text-[12px] font-semibold text-[#333D4B] whitespace-nowrap cursor-pointer transition-colors shrink-0"
                  >
                    다른 캡처 올리기
                  </button>
                </div>
              ) : (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={openFilePicker}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openFilePicker();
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
                  className={`rounded-[16px] border-[1.5px] border-dashed px-4 py-8 flex flex-col items-center justify-center gap-2.5 text-center transition-colors cursor-pointer ${
                    isDragging
                      ? 'border-[#3182F6] bg-[#E8F3FF]'
                      : 'border-[#D6DCE4] bg-[#F7F8FA] hover:border-[#3182F6]'
                  }`}
                >
                  <div className="w-12 h-12 rounded-full bg-white text-[#0059B9] flex items-center justify-center shadow-[0_1px_3px_rgba(15,23,42,0.06)]">
                    {analyzing ? <Loader2 className="w-6 h-6 animate-spin" /> : <ImagePlus className="w-6 h-6" />}
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[14px] font-bold text-[#181C23]">
                      {analyzing ? 'AI가 캡처를 분석하고 있어요…' : '캡처를 붙여넣거나(Ctrl+V) 끌어다 놓으세요'}
                    </span>
                    <span className="text-[12px] text-[#858E9A]">
                      토스·카카오뱅크·카드 결제내역 캡처를 지원해요
                    </span>
                  </div>
                </div>
              )}

              {aiError && (
                <div className="px-3 py-2.5 rounded-[12px] bg-[#FFF0F1] text-[12px] font-medium text-[#C93945] leading-relaxed">
                  {aiError}
                </div>
              )}

              {/* 인식 결과 확인 목록 */}
              {pendingItems && pendingItems.length > 0 && (
                <ul className="rounded-[16px] bg-[#F7F8FA] divide-y divide-[#ECEEF2] overflow-hidden">
                  {pendingItems.map((item) => {
                    const catName = getCategoryName(item.category_id, item.flow_type);
                    const flowCats = categories.filter((c) => c.flow_type === item.flow_type);
                    return (
                      <li key={item._key} className="px-3.5 py-3 flex flex-col gap-2.5">
                        <div className="flex items-center gap-3">
                          <RoundCheck
                            checked={item.selected}
                            onToggle={() => updatePending(item._key, { selected: !item.selected })}
                            label={`${item.memo || catName} 선택`}
                          />
                          <div className={`flex flex-col gap-0.5 min-w-0 flex-1 ${item.selected ? '' : 'opacity-45'}`}>
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-[14px] font-semibold text-[#181C23] truncate">
                                {item.memo || catName}
                              </span>
                              {item.flow_type === 'TRANSFER' ? (
                                <span className="px-1.5 py-0.5 rounded-[6px] text-[11px] font-semibold bg-[#F2F4F6] text-[#4E5968] shrink-0">
                                  이체
                                </span>
                              ) : (
                                <span
                                  className={`relative inline-flex items-center gap-0.5 pl-1.5 pr-1 py-0.5 rounded-[6px] text-[11px] font-semibold shrink-0 ${getCategoryTone(catName)}`}
                                >
                                  {formatCategoryLabel(catName)}
                                  <ChevronDown className="w-3 h-3" />
                                  <select
                                    aria-label="카테고리 변경"
                                    value={item.category_id ?? ''}
                                    onChange={(e) => handlePendingCategory(item._key, e.target.value)}
                                    className="absolute inset-0 opacity-0 cursor-pointer"
                                  >
                                    <option value="">미분류</option>
                                    {flowCats.map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.name}
                                      </option>
                                    ))}
                                  </select>
                                </span>
                              )}
                            </div>
                            <span className="text-[12px] text-[#858E9A] truncate tabular-nums">
                              {formatDotDate(item.trans_date)} · {FLOW_LABELS[item.flow_type]} ·{' '}
                              {getAccountName(item.account_id)}
                              {item.flow_type === 'TRANSFER' && item.to_account_id
                                ? ` → ${getAccountName(item.to_account_id)}`
                                : ''}
                            </span>
                          </div>
                          <span
                            className={`text-[15px] font-bold tabular-nums shrink-0 ${
                              item.selected ? 'text-[#181C23]' : 'text-[#B0B8C1]'
                            }`}
                          >
                            {formatKRW(item.amount)}
                          </span>
                          <button
                            type="button"
                            onClick={() => startEditPending(item)}
                            aria-label="거래 수정"
                            className="w-7 h-7 -mr-1 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 text-[#8B95A1] hover:bg-white hover:text-[#181C23]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {/* 등록 완료 목록 */}
              {registeredItems && registeredItems.length > 0 && (
                <div className="rounded-[16px] bg-[#F7F8FA] p-3.5 flex flex-col gap-2">
                  <div className="flex items-center gap-1.5 text-[13px] font-bold text-[#0059B9]">
                    <CheckCircle2 className="w-4 h-4" />총 {registeredItems.length}건이 등록되었습니다
                  </div>
                  <ul className="divide-y divide-[#ECEEF2]">
                    {registeredItems.map((item, idx) => (
                      <li key={idx} className="py-2 flex items-center justify-between gap-2">
                        <div className="flex flex-col min-w-0">
                          <span className="text-[13px] font-semibold text-[#181C23] truncate">
                            {item.memo || getCategoryName(item.category_id, item.flow_type)}
                          </span>
                          <span className="text-[11px] text-[#858E9A] truncate tabular-nums">
                            {formatDotDate(item.trans_date)} · {FLOW_LABELS[item.flow_type]} ·{' '}
                            {getCategoryName(item.category_id, item.flow_type)}
                          </span>
                        </div>
                        <span className="text-[13px] font-bold tabular-nums text-[#181C23] shrink-0">
                          {formatKRW(item.amount)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}

          {/* ============ 직접 입력 (인식된 내역 수정에도 공용) ============ */}
          {showForm && (
            <>
              {/* 인식 원본 정보 */}
              {isEditingPending && editingItem && (
                <div className="rounded-[12px] bg-[#F2F7FF] px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12px]">
                  <div className="flex items-center gap-1.5 min-w-0 text-[#4E5968]">
                    <Sparkles className="w-3.5 h-3.5 text-[#3182F6] shrink-0" />
                    <span className="truncate">
                      원본:{' '}
                      <strong className="font-semibold text-[#181C23]">
                        {editingItem._original.memo || '내역명 없음'}
                      </strong>{' '}
                      · <span className="tabular-nums">{formatKRW(editingItem._original.amount)}</span>
                    </span>
                  </div>
                  <span className="text-[#0059B9] font-semibold tabular-nums shrink-0">
                    {editingItem._original.trans_date.slice(5).replace('-', '.')}
                  </span>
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
                <label htmlFor="quick-amount-input" className="text-[12px] font-medium text-[#4E5968]">
                  금액
                </label>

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
                    autoFocus={!isEditingPending}
                  />
                  <span className="font-display text-[17px] md:text-[20px] font-bold text-[#181C23] shrink-0">
                    원
                  </span>
                </div>

                {!isEditingPending && (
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
                )}
              </section>

              {/* 거래처 · 내역명 (인식된 내역 수정 시) */}
              {isEditingPending && (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="merchant-input" className="text-[13px] font-semibold text-[#181C23]">
                    거래처 · 내역명
                  </label>
                  <input
                    id="merchant-input"
                    type="text"
                    value={merchant}
                    onChange={(e) => setMerchant(e.target.value)}
                    placeholder="예: 스타벅스 강남역점"
                    className="rounded-[12px] bg-[#F7F8FA] border-0 text-[14px] text-[#181C23] py-3 px-3.5 focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                  />
                </div>
              )}

              {/* Category Selector */}
              {flowType !== 'TRANSFER' && (
                <section aria-label="카테고리 선택" className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-[#181C23]">카테고리</span>
                    {flowType === 'EXPENSE' && !isEditingPending && (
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
                          <span className="truncate">{formatCategoryLabel(cat.name)}</span>
                        </button>
                      );
                    })}
                  </div>

                  {isEditingPending && (
                    <div className="flex items-center justify-between gap-3 pt-1 px-0.5">
                      <span className="text-[12px] text-[#4E5968]">
                        앞으로 이 거래처는 선택한 카테고리로 자동 분류
                      </span>
                      <RoundCheck
                        checked={rememberRule}
                        onToggle={() => setRememberRule((v) => !v)}
                        label="이 거래처를 선택한 카테고리로 자동 분류"
                      />
                    </div>
                  )}
                </section>
              )}

              {/* 목적별 저축 빠른 선택 (이체 탭) */}
              {flowType === 'TRANSFER' && activeSavingsGoals.length > 0 && !isEditingPending && (
                <section aria-label="목적별 저축 빠른 선택" className="flex flex-col gap-2">
                  <span className="text-[12px] font-semibold text-[#0059B9]">
                    목적별 저축에 바로 저금하기
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {activeSavingsGoals.map((g) => {
                      const selected = toAccountId === g.account_id;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            setToAccountId(g.account_id);
                            if (!memo.trim()) setMemo(`${g.name} 저금`);
                          }}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[12px] font-semibold transition-colors cursor-pointer ${
                            selected
                              ? 'bg-[#0059B9] text-white'
                              : 'bg-[#E8F3FF] text-[#0059B9] hover:bg-[#D5E8FF]'
                          }`}
                        >
                          <span>{g.emoji}</span>
                          <span>{g.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Account, Date & Memo */}
              <section aria-label="결제 수단 및 메모" className="flex flex-col gap-3">
                <div className={`grid gap-3 ${isEditingPending ? 'grid-cols-2' : 'grid-cols-1 md:grid-cols-2'}`}>
                  <div className={`flex flex-col gap-1 ${isEditingPending && flowType !== 'TRANSFER' ? 'order-2' : ''}`}>
                    <label htmlFor="payment-select" className="text-[12px] font-medium text-[#4E5968]">
                      {flowType === 'TRANSFER' ? '출금 계좌' : isEditingPending ? '출금 계좌 · 카드' : '결제 수단'}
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
                        {accounts.map((a) => {
                          const linkedGoal = goalByAccountId.get(a.id);
                          return (
                            <option key={a.id} value={a.id}>
                              {linkedGoal ? `${linkedGoal.emoji} ${linkedGoal.name} · ${a.name}` : a.name}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  ) : (
                    <div className={`flex flex-col gap-1 ${isEditingPending ? 'order-1' : ''}`}>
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
                    {isEditingPending ? '메모 (선택)' : '메모'}
                  </label>
                  <input
                    id="memo-input"
                    type="text"
                    placeholder={isEditingPending ? '예: 11월 학자금 원리금 상환' : '예: 마켓컬리 장보기, 점심 식사'}
                    value={memo}
                    onChange={(e) => setMemo(e.target.value)}
                    className="rounded-[12px] bg-[#F7F8FA] border-0 text-[14px] text-[#181C23] py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-[#3182F6]"
                  />
                </div>

                {flowType === 'EXPENSE' && !isEditingPending && (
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
            </>
          )}
        </div>

        {/* Sticky Footer Actions */}
        <footer className="shrink-0 flex items-center gap-2.5 px-5 md:px-6 py-4 border-t border-[#F2F4F6] bg-white">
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

          {isEditingPending ? (
            <>
              <button
                type="button"
                onClick={excludeEditingPending}
                className="px-5 py-3 rounded-[12px] bg-[#F2F4F6] text-[#4E5968] hover:bg-[#E5E8EB] text-[13px] font-semibold transition-colors cursor-pointer"
              >
                제외
              </button>
              <button
                type="button"
                onClick={completeEditPending}
                disabled={numericAmount <= 0}
                className="flex-1 py-3 rounded-[12px] bg-[#0059B9] hover:bg-[#1071E5] text-white text-[14px] font-bold transition-colors cursor-pointer disabled:opacity-40"
              >
                수정 완료
              </button>
            </>
          ) : showAiMode && registeredItems ? (
            <>
              <button
                type="button"
                onClick={openFilePicker}
                className="px-4 py-3 rounded-[12px] bg-[#F2F4F6] text-[#4E5968] hover:bg-[#E5E8EB] text-[13px] font-semibold transition-colors cursor-pointer"
              >
                다른 캡처 올리기
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-3 rounded-[12px] bg-[#0059B9] hover:bg-[#1071E5] text-white text-[14px] font-bold transition-colors cursor-pointer"
              >
                완료
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-3 rounded-[12px] bg-[#F2F4F6] text-[#4E5968] hover:bg-[#E5E8EB] text-[13px] font-semibold transition-colors cursor-pointer"
              >
                취소
              </button>
              {hasAiResult ? (
                <button
                  type="button"
                  disabled={saving || analyzing || selectedItems.length === 0}
                  onClick={handleBatchSave}
                  className="flex-1 py-3 rounded-[12px] bg-[#0059B9] hover:bg-[#1071E5] text-white text-[14px] font-bold tabular-nums transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {saving
                    ? '등록 중...'
                    : analyzing
                      ? '캡처 분석 중...'
                      : selectedItems.length > 0
                        ? `${selectedItems.length}건 (${formatKRW(selectedTotal)}) 일괄 등록하기`
                        : pendingItems
                          ? '등록할 내역을 선택하세요'
                          : '캡처를 올리면 자동으로 채워져요'}
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={saving || numericAmount <= 0}
                  className="flex-1 py-3 rounded-[12px] bg-[#0059B9] hover:bg-[#1071E5] text-white text-[14px] font-bold transition-colors cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3182F6]"
                >
                  {saving ? '저장 중...' : isEditMode ? '내역 수정하기' : '내역 저장하기'}
                </button>
              )}
            </>
          )}
        </footer>
      </form>
    </div>
  );
}
