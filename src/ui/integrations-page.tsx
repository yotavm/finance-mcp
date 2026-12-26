import { PageDocument } from './document.js';
import { WorkspaceHeader } from './workspace-header.js';
import { BankIntegrations } from './settings/banks.js';
import type { SettingsConfig } from './settings/types.js';

export function IntegrationsPage({
  accountName,
  message,
  reports,
  ...props
}: {
  reports?: { id: string; createdAt: number }[];
  accountName?: string;
  message?: string;
  csrf: string;
  passkeyConfirmed: boolean;
  profiles: SettingsConfig['profiles'];
}) {
  return (
    <PageDocument title="Bank integrations · Finance">
      <WorkspaceHeader
        active="Integrations"
        csrf={props.csrf}
        accountName={accountName}
      />
      <main className="integrations-page">
        {message && (
          <p className="notice" role="status">
            {message}
          </p>
        )}
        {!!reports?.length && (
          <details className="recent-debug">
            <summary>Recent private debug reports ({reports.length})</summary>
            <p>Available for 15 minutes. Times shown in Jerusalem.</p>
            {reports.map(({ id, createdAt }) => (
              <p key={id}>
                <a href={'/monitor/settings/debug/' + id}>
                  Test at{' '}
                  {new Date(createdAt).toLocaleTimeString('en-GB', {
                    timeZone: 'Asia/Jerusalem',
                  })}{' '}
                  · View log and screenshots
                </a>
              </p>
            ))}
          </details>
        )}
        <BankIntegrations {...props} />
      </main>
    </PageDocument>
  );
}
