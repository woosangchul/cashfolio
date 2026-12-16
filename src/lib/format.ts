export function formatKRW(amount: number, showSign = false): string {
  const rounded = Math.round(amount);
  const abs = Math.abs(rounded).toLocaleString('ko-KR');
  if (rounded < 0) return `-${abs}원`;
  if (showSign && rounded > 0) return `+${abs}원`;
  return `${abs}원`;
}

/**
 * Formats KRW in readable Korean units matching Stitch dashboard cards:
 * e.g., 128400000 -> "1억 2,840만원", 13500000 -> "1,350만원", 742000 -> "742,000원"
 */
export function formatCompactKRW(
  amount: number,
  options: { showSign?: boolean; omitWon?: boolean; shortEok?: boolean } = {}
): string {
  const { showSign = false, omitWon = false, shortEok = false } = options;
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? '-' : showSign && rounded > 0 ? '+' : '';
  const abs = Math.abs(rounded);

  if (shortEok && abs >= 100_000_000) {
    const eokVal = (abs / 100_000_000).toFixed(2).replace(/\.?0+$/, '');
    return `${sign}${eokVal}억`;
  }

  if (abs >= 100_000_000) {
    const eok = Math.floor(abs / 100_000_000);
    const man = Math.round((abs % 100_000_000) / 10_000);
    const suffix = omitWon ? '만' : '만원';
    if (man === 0) return `${sign}${eok.toLocaleString('ko-KR')}억${omitWon ? '' : '원'}`;
    return `${sign}${eok.toLocaleString('ko-KR')}억 ${man.toLocaleString('ko-KR')}${suffix}`;
  }

  if (abs >= 1_000_000) {
    const man = Math.round(abs / 10_000);
    return `${sign}${man.toLocaleString('ko-KR')}${omitWon ? '만' : '만원'}`;
  }

  return `${sign}${abs.toLocaleString('ko-KR')}${omitWon ? '' : '원'}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  return `${y}년 ${m}월`;
}

export function formatUSD(amount: number): string {
  return `$${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPercent(rate: number): string {
  const sign = rate > 0 ? '+' : '';
  return `${sign}${rate.toFixed(1)}%`;
}

export function getMonthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  return getMonthKey(new Date(y, m - 1 + delta, 1));
}
