import {
  dayNumber,
  merchantKey,
  shiftDay,
  type Entry,
} from './transactions.js';

const intervals = [
  { cadence: 'weekly', days: 7, tolerance: 1, perYear: 52, months: 0 },
  { cadence: 'monthly', days: 30, tolerance: 4, perYear: 12, months: 1 },
  { cadence: 'quarterly', days: 91, tolerance: 5, perYear: 4, months: 3 },
  { cadence: 'annual', days: 365, tolerance: 5, perYear: 1, months: 12 },
];
function nextDate(day: string, months: number, anchor: number) {
  if (!months) return shiftDay(day, 7);
  const date = new Date(day);
  date.setUTCMonth(date.getUTCMonth() + months + 1, 0);
  date.setUTCDate(Math.min(anchor, date.getUTCDate()));
  return date.toISOString().slice(0, 10);
}

// Use the latest uninterrupted run. Keep cards and currencies separate.
function detect(group: Entry[], asOf: string) {
  group.sort((a, b) => b.day.localeCompare(a.day));
  const last = group[0]!;
  for (const interval of intervals) {
    const run = [last];
    for (const row of group.slice(1)) {
      const gap = dayNumber(run.at(-1)!.day) - dayNumber(row.day);
      if (Math.abs(gap - interval.days) > interval.tolerance) break;
      run.push(row);
    }
    if (run.length < (interval.months === 12 ? 2 : 3)) continue;
    const amounts = run.map((r) => -r.cents);
    const previous = amounts[1]!;
    const latest = amounts[0]!;
    // A prior price change should not erase an otherwise regular series.
    const stable = amounts
      .slice(1)
      .every((a, i) => Math.abs(a - amounts[i]!) <= a * 0.5);
    if (!stable) continue;
    const anchor = Math.max(...run.map((r) => Number(r.day.slice(8))));
    const next = nextDate(last.day, interval.months, anchor);
    const overdue = dayNumber(asOf) - dayNumber(next) > interval.tolerance;
    return {
      merchant: last.merchant,
      currency: last.currency,
      cadence: interval.cadence,
      confidence:
        run.length >= 4 && latest === previous ? 'higher' : 'possible',
      occurrences: run.length,
      lastCharge: last.day,
      amount: latest / 100,
      previousAmount: previous / 100,
      priceChange: (latest - previous) / 100,
      status: overdue ? 'possibly_lapsed' : 'recurring_candidate',
      estimatedNextCharge: overdue ? null : next,
      priceChanges: run.slice(0, -1).flatMap((r, i) =>
        r.cents === run[i + 1]!.cents
          ? []
          : [
              {
                date: r.day,
                from: -run[i + 1]!.cents / 100,
                to: -r.cents / 100,
              },
            ],
      ),
      monthlyEquivalent: Math.round((latest * interval.perYear) / 12) / 100,
      annualizedCost: (latest * interval.perYear) / 100,
    };
  }
}

export function subscriptions(rows: Entry[], end: string) {
  const groups = new Map<string, Entry[]>();
  for (const row of rows) {
    if (row.installment || row.cents >= 0 || !row.merchant) continue;
    const key = JSON.stringify([
      row.account,
      row.currency,
      merchantKey(row.merchant),
    ]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  const candidates = [...groups.values()]
    .map((group) => detect(group, end))
    .filter((c) => c !== undefined);
  const costs = new Map<string, number>();
  for (const item of candidates) {
    if (item.estimatedNextCharge)
      costs.set(
        item.currency,
        (costs.get(item.currency) ?? 0) + Math.round(item.annualizedCost * 100),
      );
  }
  return {
    notice:
      'Estimates from recurring debits, not confirmed subscriptions. A missing expected payment may indicate a lapse. Costs exclude overdue candidates.',
    estimatedCosts: [...costs].map(([currency, cents]) => ({
      currency,
      monthly: Math.round(cents / 12) / 100,
      annual: cents / 100,
    })),
    candidates: candidates.sort((a, b) =>
      (a.estimatedNextCharge ?? 'z').localeCompare(
        b.estimatedNextCharge ?? 'z',
      ),
    ),
  };
}
