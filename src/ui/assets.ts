import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import { monitorCss } from '../styles.js';

export function mountOwnerAssets(app: Express) {
  app.use(
    '/monitor/brand',
    express.static(join(process.cwd(), 'assets/brand'), {
      index: false,
      redirect: false,
    }),
  );
  app.use(
    '/monitor/logos',
    express.static(join(process.cwd(), 'assets/providers'), {
      index: false,
      redirect: false,
    }),
  );
  app.get('/monitor/style.css', (_req, res) =>
    res.type('css').send(monitorCss),
  );
  const scripts = [
    ['/monitor/clients.js', join(process.cwd(), 'dist/clients-browser.js')],
    [
      '/monitor/client-secret.js',
      join(process.cwd(), 'dist/client-secret-browser.js'),
    ],
    [
      '/monitor/max-verification-browser.js',
      join(process.cwd(), 'dist/max-verification-browser.js'),
    ],
    [
      '/monitor/integrations.js',
      join(process.cwd(), 'dist/integrations-browser.js'),
    ],
    [
      '/monitor/bank-test-messages.js',
      join(process.cwd(), 'dist/bank-test-messages.js'),
    ],
    ['/monitor/add-bank.js', join(process.cwd(), 'dist/add-bank-browser.js')],
    ['/monitor/bank-test.js', join(process.cwd(), 'dist/bank-test-browser.js')],
    ['/monitor/theme.js', join(process.cwd(), 'dist/theme-browser.js')],
    ['/monitor/passkeys.js', join(process.cwd(), 'dist/passkey-browser.js')],
    [
      '/monitor/webauthn.js',
      fileURLToPath(
        new URL(
          '../dist/bundle/index.umd.min.js',
          import.meta.resolve('@simplewebauthn/browser'),
        ),
      ),
    ],
  ] as const;
  for (const [route, path] of scripts)
    app.get(route, (_req, res) =>
      res.type('js').send(readFileSync(path, 'utf8')),
    );
}
