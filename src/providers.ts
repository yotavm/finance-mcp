import { CompanyTypes, SCRAPERS } from 'israeli-bank-scrapers-core';

export const credentialFields = {
  username: { label: 'Bank username', type: 'text', maxLength: 256 },
  password: { label: 'Bank password', type: 'password', maxLength: 256 },
  userCode: { label: 'User code', type: 'text', maxLength: 256 },
  id: { label: 'ID number', type: 'text', maxLength: 256 },
  num: { label: 'Identification code', type: 'text', maxLength: 256 },
  card6Digits: {
    label: 'Last 6 digits of your card',
    type: 'password',
    maxLength: 6,
  },
  nationalID: { label: 'National ID number', type: 'text', maxLength: 256 },
  email: { label: 'Email address', type: 'email', maxLength: 256 },
  otpLongTermToken: {
    label: 'Long-term authentication token',
    type: 'password',
    maxLength: 4096,
  },
} as const;
export type CredentialField = keyof typeof credentialFields;
const cards: string[] = ['max', 'visaCal', 'isracard', 'amex'];
const benefits: string[] = ['beyahadBishvilha', 'behatsdaa'];
export const providers = Object.values(CompanyTypes).map((id) => ({
  id,
  name: SCRAPERS[id].name,
  group: cards.includes(id)
    ? ('Credit cards' as const)
    : benefits.includes(id)
      ? ('Benefits services' as const)
      : ('Banks' as const),
  // One Zero accepts a persistent token instead of an interactive OTP callback.
  fields: (id === CompanyTypes.oneZero
    ? ['email', 'password', 'otpLongTermToken']
    : SCRAPERS[id].loginFields) as CredentialField[],
}));
export function providerInfo(id: `${CompanyTypes}`) {
  return providers.find((p) => p.id === id)!;
}
