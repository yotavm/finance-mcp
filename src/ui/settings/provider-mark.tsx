import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { providers } from '../../providers.js';

const jpegProviders = new Set([
  'amex',
  'beyahadBishvilha',
  'beinleumi',
  'massad',
  'mercantile',
  'mizrahi',
  'otsarHahayal',
  'pagi',
  'visaCal',
]);
export function ProviderMark({
  provider,
}: {
  provider: (typeof providers)[number];
}) {
  const extension = jpegProviders.has(provider.id) ? 'jpg' : 'png';
  const filename = provider.id + '.' + extension;
  if (!existsSync(join(process.cwd(), 'assets/providers', filename))) {
    return (
      <span className="provider-mark" aria-hidden="true">
        {provider.name.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return (
    <span className="provider-mark" aria-hidden="true">
      <img
        src={`/monitor/logos/${provider.id}.${extension}`}
        alt=""
        width="40"
        height="40"
      />
    </span>
  );
}
