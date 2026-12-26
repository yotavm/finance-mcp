import type { Profile } from '../config.js';
import { providerInfo } from '../providers.js';

const guides = {
  Banks: {
    sourceType: 'bank',
    bestFor: [
      'cash flow',
      'reported account balances',
      'transfers',
      'direct debits',
    ],
    interpretation:
      'Debits can include transfers and credit card settlements. Credits can include transfers and refunds. Check descriptions before labeling income or spending.',
    overlap:
      'A card payment may cover many purchases. Do not add it to itemized card spending.',
    subscriptions:
      'Use for direct debits. For individual services billed to a card, prefer the card profile.',
  },
  'Credit cards': {
    sourceType: 'credit_card',
    bestFor: [
      'merchant purchases',
      'recurring card charges',
      'refunds',
      'installments',
    ],
    interpretation:
      'A purchase date may differ from the billing date. A card balance or credit limit is not cash available in a bank account.',
    overlap:
      'Do not add card purchases to the matching settlement debit on the bank statement.',
    subscriptions:
      'Prefer merchant-level charges. Recurring installments are excluded from subscription detection.',
  },
  'Benefits services': {
    sourceType: 'benefits',
    bestFor: ['benefit activity', 'redemptions'],
    interpretation:
      'Treat activity as provider-specific benefits. Check the reported units before interpreting amounts as money.',
    overlap: 'Keep benefit activity separate from bank and card totals.',
    subscriptions:
      'Use the payment provider for recurring charges when available.',
  },
} as const;

export function profileSource(company: Profile['company']) {
  const provider = providerInfo(company);
  return { providerName: provider.name, ...guides[provider.group] };
}
