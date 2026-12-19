'use client';

import type { SignalResult } from './calculations';

export const CHART_COLORS = [
  '#3182F6',
  '#F04452',
  '#027E4D',
  '#8B5CF6',
  '#F59E0B',
  '#0EA5E9',
  '#EC4899',
  '#14B8A6',
  '#6366F1',
  '#94A3B8',
];

export function SignalBadge({ signal }: { signal: SignalResult }) {
  const cls =
    signal.level === 'risk'
      ? 'bg-[#FFF0F1] text-[#C93945]'
      : signal.level === 'warn'
        ? 'bg-[#FFF8E6] text-[#B45309]'
        : 'bg-[#E8FAF2] text-[#027E4D]';
  const dot =
    signal.level === 'risk'
      ? 'bg-[#C93945]'
      : signal.level === 'warn'
        ? 'bg-[#D97706]'
        : 'bg-[#027E4D]';

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12px] font-semibold whitespace-nowrap ${cls}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      {signal.label}
      {signal.detail ? <span className="font-normal opacity-80 tabular-nums">({signal.detail})</span> : null}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  sub,
  badge,
  tone = 'default',
}: {
  label: string;
  value: string;
  sub?: string;
  badge?: React.ReactNode;
  tone?: 'default' | 'up' | 'down' | 'green';
}) {
  const valColor =
    tone === 'up'
      ? 'text-[#C93945]'
      : tone === 'down'
        ? 'text-[#0059B9]'
        : tone === 'green'
          ? 'text-[#027E4D]'
          : 'text-[#181C23]';

  return (
    <div className="bg-white rounded-[20px] p-4 md:p-5 border border-[#ECEEF2] flex flex-col justify-between gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-semibold text-[#4E5968] truncate">{label}</span>
        {badge}
      </div>
      <div>
        <p className={`font-display text-[20px] md:text-[22px] font-extrabold tracking-[-0.4px] tabular-nums ${valColor}`}>
          {value}
        </p>
        {sub ? <p className="text-[12px] text-[#858E9A] mt-0.5 truncate">{sub}</p> : null}
      </div>
    </div>
  );
}

export function SectionCard({
  title,
  subtitle,
  right,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`bg-white rounded-[24px] p-5 md:p-6 border border-[#ECEEF2] flex flex-col gap-4 ${className}`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[16px] md:text-[17px] font-bold text-[#181C23]">{title}</h3>
          {subtitle ? <p className="text-[12px] md:text-[13px] text-[#4E5968] mt-0.5">{subtitle}</p> : null}
        </div>
        {right}
      </header>
      {children}
    </section>
  );
}

export function fmtPct(ratio: number, digits = 2, showSign = true): string {
  const pct = ratio * 100;
  const sign = showSign && pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(digits)}%`;
}

export function fmtWon(val: number, showSign = false): string {
  const rounded = Math.round(val);
  const abs = Math.abs(rounded).toLocaleString('ko-KR');
  if (rounded < 0) return `-₩${abs}`;
  if (showSign && rounded > 0) return `+₩${abs}`;
  return `₩${abs}`;
}

export function fmtAxisWon(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 100_000_000) return `${(val / 100_000_000).toFixed(1)}억`;
  if (abs >= 10_000) return `${Math.round(val / 10_000).toLocaleString('ko-KR')}만`;
  return `${Math.round(val).toLocaleString('ko-KR')}`;
}
