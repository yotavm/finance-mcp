import { z } from 'zod';

const localDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jerusalem',
});
export const today = () => localDay.format(new Date());
export const dayNumber = (date: string) => Date.parse(date) / 86400000;
export const shiftDay = (date: string, days: number) =>
  new Date((dayNumber(date) + days) * 86400000).toISOString().slice(0, 10);
export const clean = (text: string) =>
  text
    .normalize('NFKC')
    .replace(/[\p{Cf}\p{Cc}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
export const merchantKey = (text: string) =>
  clean(text)
    .toLowerCase()
    .replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2]/g, '');
const currency = (code: string) =>
  ['NIS', '₪', 'ILS'].includes(code.toUpperCase()) ? 'ILS' : code.toUpperCase();
const accountSchema = z.object({
  balance: z.number().nullish(),
  currency: z.string().nullish(),
  txns: z.array(z.unknown()),
});
const transaction = z.object({
  date: z.union([z.iso.date(), z.iso.datetime({ offset: true })]),
  processedDate: z
    .union([z.iso.date(), z.iso.datetime({ offset: true })])
    .optional(),
  chargedAmount: z.number(),
  originalCurrency: z.string().nullish(),
  chargedCurrency: z.string().nullish(),
  originalAmount: z.number().nullish(),
  status: z.enum(['completed', 'pending']),
  description: z.string(),
  category: z.string().nullish(),
  type: z.string().optional(),
  installments: z
    .object({ number: z.int().positive(), total: z.int().positive() })
    .nullish(),
});
export type Entry = {
  day: string;
  merchant: string;
  category: string;
  currency: string;
  cents: number;
  account: number;
  installment: boolean;
};
export function normalize(accounts: unknown[], start: string, end: string) {
  const rows: Entry[] = [];
  const balances: { amount: number; currency: string }[] = [];
  let pending = 0,
    skipped = 0;
  for (const [index, value] of accounts.entries()) {
    const account = accountSchema.safeParse(value);
    if (!account.success) {
      skipped++;
      continue;
    }
    const { balance, txns, currency: unit } = account.data;
    if (balance != null)
      balances.push({ amount: balance, currency: currency(unit || 'unknown') });
    for (const raw of txns) {
      const parsed = transaction.safeParse(raw);
      if (!parsed.success) {
        skipped++;
        continue;
      }
      const t = parsed.data;
      const installment = !!t.installments || t.type === 'installments';
      const date = installment && t.processedDate ? t.processedDate : t.date;
      const time = Date.parse(date);
      if (!Number.isFinite(time)) {
        skipped++;
        continue;
      }
      const day = localDay.format(time);
      if (day < start || day > end) continue;
      if (t.status === 'pending') {
        pending++;
        continue;
      }
      const cents = Math.round(t.chargedAmount * 100);
      if (
        !Number.isSafeInteger(cents) ||
        Math.abs(t.chargedAmount * 100 - cents) > 0.00001
      ) {
        skipped++;
        continue;
      }
      const original =
        t.originalAmount == null || t.originalAmount === t.chargedAmount
          ? t.originalCurrency
          : undefined;
      rows.push({
        account: index,
        day,
        cents,
        installment,
        currency: currency(t.chargedCurrency || unit || original || 'unknown'),
        merchant: clean(t.description).slice(0, 180),
        category: clean(t.category ?? '').slice(0, 80) || 'Uncategorized',
      });
    }
  }
  return { rows, balances, pending, skipped };
}

export function totals(rows: Entry[]) {
  const groups = new Map<
    string,
    { debits: number; credits: number; categories: Map<string, number> }
  >();
  for (const { currency, cents, category } of rows) {
    const group = groups.get(currency) ?? {
      debits: 0,
      credits: 0,
      categories: new Map<string, number>(),
    };
    if (cents < 0) {
      group.debits -= cents;
      group.categories.set(
        category,
        (group.categories.get(category) ?? 0) - cents,
      );
    } else group.credits += cents;
    if (
      !Number.isSafeInteger(group.debits) ||
      !Number.isSafeInteger(group.credits)
    )
      throw new Error('Invalid total');
    groups.set(currency, group);
  }
  return [...groups].map(([currency, g]) => ({
    currency,
    debits: g.debits / 100,
    credits: g.credits / 100,
    netFlow: (g.credits - g.debits) / 100,
    categories: [...g.categories]
      .sort((a, b) => b[1] - a[1])
      .map(([category, cents]) => ({ category, debits: cents / 100 })),
  }));
}

export function compare(rows: Entry[], previousEnd: string, start: string) {
  const previous = totals(rows.filter((r) => r.day <= previousEnd));
  const current = totals(rows.filter((r) => r.day >= start));
  const currencies = new Set([...previous, ...current].map((g) => g.currency));
  const changes = [...currencies].map((currency) => {
    const before = previous.find((g) => g.currency === currency)?.debits ?? 0;
    const after = current.find((g) => g.currency === currency)?.debits ?? 0;
    return {
      currency,
      debitChange: Math.round((after - before) * 100) / 100,
      percent: before
        ? Math.round(((after - before) * 10000) / before) / 100
        : null,
    };
  });
  return { previous, current, changes };
}

export function search(rows: Entry[], query: string, limit: number) {
  const key = merchantKey(query);
  const matches = rows
    .filter((r) => merchantKey(r.merchant).includes(key))
    .sort((a, b) => b.day.localeCompare(a.day));
  return {
    matchCount: matches.length,
    totals: totals(matches),
    matches: matches
      .slice(0, limit)
      .map(({ day, merchant, category, cents, currency, installment }) => ({
        day,
        merchant,
        category,
        amount: cents / 100,
        currency,
        installment,
      })),
  };
}
