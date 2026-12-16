import { GoogleGenAI } from '@google/genai';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { DEMO_COOKIE_NAME, DEMO_COOKIE_VALUE } from '@/lib/demoData';
import { createClient } from '@/lib/supabase/server';
import type { Account, Category, ExpenseType, FlowType } from '@/types/database';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/gif',
  'image/bmp',
  'image/tiff',
]);

interface RawParsedTransaction {
  flow_type?: string;
  amount?: number;
  trans_date?: string;
  account_id?: string | null;
  to_account_id?: string | null;
  category_id?: string | null;
  expense_type?: string | null;
  is_recurring?: boolean;
  memo?: string;
}

export interface ParsedTransactionPayload {
  account_id: string;
  to_account_id: string | null;
  category_id: string | null;
  trans_date: string;
  amount: number;
  flow_type: FlowType;
  expense_type: ExpenseType;
  is_recurring: boolean;
  memo: string;
}

function normalizeMimeType(mime: string): string {
  const lower = mime.toLowerCase();
  if (lower === 'image/jpg') return 'image/jpeg';
  return lower;
}

function sanitizeParsedTransactions(
  rawList: RawParsedTransaction[],
  accounts: Pick<Account, 'id' | 'name' | 'type'>[],
  categories: Pick<Category, 'id' | 'name' | 'flow_type' | 'default_expense_type'>[],
  defaultDate: string
): ParsedTransactionPayload[] {
  if (accounts.length === 0) return [];

  const accountIds = new Set(accounts.map((a) => a.id));
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const safeDefaultDate = /^\d{4}-\d{2}-\d{2}$/.test(defaultDate)
    ? defaultDate
    : new Date().toISOString().slice(0, 10);

  const sanitized: ParsedTransactionPayload[] = [];

  for (const item of rawList) {
    const amount = Number(item.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    let flowType: FlowType =
      item.flow_type === 'INCOME' || item.flow_type === 'TRANSFER'
        ? item.flow_type
        : 'EXPENSE';

    const accountId =
      item.account_id && accountIds.has(item.account_id)
        ? item.account_id
        : accounts[0].id;

    let toAccountId: string | null = null;
    if (flowType === 'TRANSFER') {
      if (
        item.to_account_id &&
        accountIds.has(item.to_account_id) &&
        item.to_account_id !== accountId
      ) {
        toAccountId = item.to_account_id;
      } else {
        // 이체 대상 계좌를 특정할 수 없으면 지출로 안전하게 전환
        flowType = 'EXPENSE';
      }
    }

    let categoryId: string | null = null;
    if (flowType !== 'TRANSFER') {
      const matched = item.category_id ? categoryMap.get(item.category_id) : undefined;
      if (matched && matched.flow_type === flowType) {
        categoryId = matched.id;
      } else {
        categoryId = categories.find((c) => c.flow_type === flowType)?.id ?? null;
      }
    }

    let expenseType: ExpenseType = null;
    if (flowType === 'EXPENSE') {
      if (item.expense_type === 'FIXED' || item.expense_type === 'VARIABLE') {
        expenseType = item.expense_type;
      } else {
        const matchedCat = categoryId ? categoryMap.get(categoryId) : undefined;
        expenseType = matchedCat?.default_expense_type ?? 'VARIABLE';
      }
    }

    const transDate =
      item.trans_date && /^\d{4}-\d{2}-\d{2}$/.test(item.trans_date)
        ? item.trans_date
        : safeDefaultDate;

    const memo = typeof item.memo === 'string' ? item.memo.trim().slice(0, 120) : '';

    sanitized.push({
      account_id: accountId,
      to_account_id: toAccountId,
      category_id: categoryId,
      trans_date: transDate,
      amount: Math.round(amount),
      flow_type: flowType,
      expense_type: expenseType,
      is_recurring: flowType === 'EXPENSE' ? Boolean(item.is_recurring) : false,
      memo,
    });
  }

  return sanitized;
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    let user = null;
    try {
      const { data } = await supabase.auth.getUser();
      user = data.user;
    } catch {
      user = null;
    }

    const cookieStore = await cookies();
    const isDemo = cookieStore.get(DEMO_COOKIE_NAME)?.value === DEMO_COOKIE_VALUE;

    if (!user && !isDemo) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            '서버에 GEMINI_API_KEY가 설정되지 않았습니다. .env.local에 GEMINI_API_KEY를 추가한 뒤 서버를 재시작해 주세요.',
        },
        { status: 503 }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: '이미지 파일이 전달되지 않았습니다.' }, { status: 400 });
    }

    if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: '이미지 크기는 10MB 이하만 지원합니다.' },
        { status: 400 }
      );
    }

    const mimeType = normalizeMimeType(file.type || '');
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return NextResponse.json(
        { error: '지원하지 않는 이미지 형식입니다. PNG, JPG, WEBP 이미지를 올려주세요.' },
        { status: 400 }
      );
    }

    const accountsRaw = formData.get('accounts');
    const categoriesRaw = formData.get('categories');
    const defaultDateRaw = formData.get('defaultDate');

    const accounts = JSON.parse(
      typeof accountsRaw === 'string' ? accountsRaw : '[]'
    ) as Pick<Account, 'id' | 'name' | 'type'>[];
    const categories = JSON.parse(
      typeof categoriesRaw === 'string' ? categoriesRaw : '[]'
    ) as Pick<Category, 'id' | 'name' | 'flow_type' | 'default_expense_type'>[];
    const defaultDate =
      typeof defaultDateRaw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(defaultDateRaw)
        ? defaultDateRaw
        : new Date().toISOString().slice(0, 10);

    if (accounts.length === 0) {
      return NextResponse.json(
        { error: '등록된 계좌가 없어 거래를 연결할 수 없습니다.' },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    const base64Data = Buffer.from(bytes).toString('base64');

    const prompt = [
      '당신은 한국 가계부 거래내역 자동 추출 전문가입니다.',
      '첨부된 캡처 이미지(은행 이체 확인증, 토스/카카오페이 송금 내역, 카드 승인 내역, 입출금 거래내역 목록, 영수증 등)에서 금융 거래를 추출해 JSON으로 반환하세요.',
      '',
      `기준 오늘 날짜: ${defaultDate}`,
      `사용자 계좌 목록: ${JSON.stringify(accounts)}`,
      `사용자 카테고리 목록: ${JSON.stringify(categories)}`,
      '',
      '분류 규칙:',
      '1. amount는 0보다 큰 원화 정수 금액만 입력하세요.',
      '2. trans_date는 YYYY-MM-DD 형식으로 작성하세요. 연도가 생략된 경우 기준 오늘 날짜의 연도를 사용하세요.',
      '3. 계좌 간 이동(내 계좌로 이체, 카드대금 납부 등)으로 사용자 계좌 목록에 출금 계좌(account_id)와 입금 계좌(to_account_id)가 모두 명확히 매칭될 때만 flow_type을 "TRANSFER"로 설정하세요.',
      '4. 입금/급여/배당/송금받기 등은 "INCOME"으로 설정하고 flow_type="INCOME"인 카테고리 중 가장 적절한 category_id를 고르세요.',
      '5. 카드 결제, 영수증, 타인/가맹점/월세/생활비 등으로 보낸 일반 출금·이체는 "EXPENSE"로 설정하고 flow_type="EXPENSE"인 카테고리 중 가장 적절한 category_id와 expense_type("FIXED" 또는 "VARIABLE")을 고르세요.',
      '6. 월세, 관리비, 보험료, 통신비, 정기구독 등 매달 반복되는 고정 지출이면 expense_type="FIXED", is_recurring=true로 설정하세요.',
      '7. memo는 가맹점명, 받는분/보내는분, 핵심 거래 내용을 짧고 명확한 한국어로 작성하세요.',
      '8. 거래내역을 전혀 식별할 수 없는 이미지라면 transactions를 빈 배열([])로 반환하세요.',
    ].join('\n');

    const ai = new GoogleGenAI({ apiKey });
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      store: false,
      generation_config: {
        thinking_level: 'minimal',
      },
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: base64Data,
        },
        {
          type: 'text',
          text: prompt,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            transactions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  flow_type: { type: 'string', enum: ['EXPENSE', 'INCOME', 'TRANSFER'] },
                  amount: { type: 'number' },
                  trans_date: { type: 'string' },
                  account_id: { type: 'string' },
                  to_account_id: { type: ['string', 'null'] },
                  category_id: { type: ['string', 'null'] },
                  expense_type: { type: ['string', 'null'], enum: ['FIXED', 'VARIABLE', null] },
                  is_recurring: { type: 'boolean' },
                  memo: { type: 'string' },
                },
                required: [
                  'flow_type',
                  'amount',
                  'trans_date',
                  'account_id',
                  'to_account_id',
                  'category_id',
                  'expense_type',
                  'is_recurring',
                  'memo',
                ],
              },
            },
          },
          required: ['transactions'],
        },
      },
    });

    const rawText = interaction.output_text;
    if (!rawText) {
      return NextResponse.json(
        { error: 'Gemini 응답이 비어 있습니다. 다른 이미지로 다시 시도해 주세요.' },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(rawText) as { transactions?: RawParsedTransaction[] };
    const transactions = sanitizeParsedTransactions(
      Array.isArray(parsed.transactions) ? parsed.transactions : [],
      accounts,
      categories,
      defaultDate
    );

    if (transactions.length === 0) {
      return NextResponse.json(
        { error: '이미지에서 거래내역을 인식하지 못했습니다. 금액과 내역이 보이는 캡처를 올려주세요.' },
        { status: 422 }
      );
    }

    return NextResponse.json({ transactions });
  } catch (err) {
    console.error('Failed to parse transaction image:', err);
    const message =
      err instanceof Error ? err.message : '이미지 분석 중 알 수 없는 오류가 발생했습니다.';
    return NextResponse.json(
      { error: `이미지 분석 중 오류가 발생했습니다: ${message}` },
      { status: 500 }
    );
  }
}
