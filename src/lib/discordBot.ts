import { timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

/** 봇 → API 호출 인증 (Authorization: Bearer BOT_API_SECRET). 실패 시 응답을 반환. */
export function authorizeBot(request: Request): NextResponse | null {
  const secret = process.env.BOT_API_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: '서버에 BOT_API_SECRET이 설정되지 않았습니다.' },
      { status: 503 }
    );
  }
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const a = Buffer.from(token);
  const b = Buffer.from(secret);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: '인증에 실패했습니다.' }, { status: 401 });
  }
  return null;
}

export interface DiscordLink {
  discord_user_id: string;
  household_id: string;
  linked_by: string | null;
}

/** 디스코드 ID로 연동된 가계부 조회 */
export async function findLink(
  admin: ReturnType<typeof createAdminClient>,
  discordUserId: unknown
): Promise<DiscordLink | null> {
  if (typeof discordUserId !== 'string' || !/^\d{5,25}$/.test(discordUserId)) return null;
  const { data } = await admin
    .from('discord_links')
    .select('discord_user_id, household_id, linked_by')
    .eq('discord_user_id', discordUserId)
    .maybeSingle();
  return (data as DiscordLink | null) ?? null;
}

/** 한국 시간 기준 오늘 날짜 (YYYY-MM-DD) */
export function todayKST(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
}
