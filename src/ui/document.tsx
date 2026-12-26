import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ThemeToggle } from './components.js';

export function PageDocument({
  title,
  children,
  className,
  refresh = false,
}: {
  title: string;
  children: ReactNode;
  className?: string;
  refresh?: boolean;
}) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <title>{title}</title>
        <link
          rel="icon"
          href="/monitor/brand/favicon.svg"
          type="image/svg+xml"
        />
        <script type="module" src="/monitor/theme.js" />
        <script type="module" src="/monitor/passkeys.js" />
        <script type="module" src="/monitor/bank-test.js" />
        <script type="module" src="/monitor/add-bank.js" />
        <script type="module" src="/monitor/integrations.js" />
        <link rel="stylesheet" href="/monitor/style.css" />
        {refresh && <meta httpEquiv="refresh" content="30" />}
      </head>
      <body className={className}>
        <ThemeToggle />
        {children}
      </body>
    </html>
  );
}
export function renderPage(page: ReactNode) {
  return '<!doctype html>' + renderToStaticMarkup(page);
}
