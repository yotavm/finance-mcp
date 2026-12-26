import { once } from 'node:events';
import type { Config } from '../src/config.js';
import { hashSecret } from '../src/security.js';
import { createApp } from '../src/app.js';
import type { runScraper } from '../src/scrape.js';
import { createBankService } from '../src/mcp.js';

export const ownerKey = 'test-owner-key-with-at-least-32-characters';
export const apiToken = 'test-api-token-with-at-least-32-characters';
export function testConfig(): Config {
  return {
    publicUrl: 'https://finance.example',
    host: '127.0.0.1',
    port: 3847,
    ownerKeyHash: hashSecret(ownerKey),
    apiTokenHash: hashSecret(apiToken),
    cookieKey: 'c'.repeat(43),
    clients: [
      {
        client_id: 'test-client',
        client_name: 'Test client',
        client_secret: 's'.repeat(43),
        redirect_uris: ['https://client.example/callback'],
      },
    ],
    profiles: [
      {
        id: 'mizrahi',
        company: 'mizrahi',
        credentials: { username: 'private-user', password: 'private-password' },
      },
    ],
    executablePath: '/does-not-exist',
  };
}

export async function startTestApp(
  config = testConfig(),
  runner?: typeof runScraper,
) {
  const service = createBankService(
    config,
    runner ??
      (async () => ({
        success: true,
        accounts: [{ accountNumber: '123', txns: [] }],
      })),
    0,
  );
  const { app, provider, audit, users, closeWorkspaces } = createApp(
    config,
    service,
  );
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No address');
  const base = `http://127.0.0.1:${address.port}`;
  const cookies = new Map<string, string>();
  async function request(path: string, init: RequestInit = {}) {
    const target = path.startsWith(config.publicUrl)
      ? path.slice(config.publicUrl.length)
      : path;
    const headers = new Headers(init.headers);
    if (cookies.size)
      headers.set(
        'cookie',
        [...cookies].map(([key, value]) => `${key}=${value}`).join('; '),
      );
    const response = await fetch(`${base}${target}`, {
      ...init,
      headers,
      redirect: 'manual',
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const index = pair!.indexOf('=');
      cookies.set(pair!.slice(0, index), pair!.slice(index + 1));
    }
    return response;
  }
  return {
    request,
    base,
    provider,
    audit,
    users,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          audit.close();
          closeWorkspaces();
          resolve();
        });
      }),
  };
}
