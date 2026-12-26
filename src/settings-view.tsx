import { ClientsPage } from './ui/clients-page.js';
import { PageDocument } from './ui/document.js';
import { WorkspaceHeader } from './ui/workspace-header.js';
import { settingsTabs, type SettingsTab } from './ui/settings/navigation.js';
import type { SettingsData } from './ui/settings/types.js';
import { OverviewSettings } from './ui/settings/overview.js';
import { SecuritySettings } from './ui/settings/security.js';

import { AccessSettings } from './ui/settings/access.js';
import { UsersSettings } from './ui/settings/users.js';
export { settingsTabs };
export type { SettingsTab } from './ui/settings/navigation.js';

export function Settings({
  tab,
  message,
  ...data
}: SettingsData & { tab: SettingsTab | 'clients'; message?: string }) {
  if (tab === 'clients') return <ClientsPage {...data} message={message} />;
  const current = settingsTabs[tab];
  return (
    <PageDocument
      title={`${current.label} · Finance`}
      className="settings-page"
    >
      <WorkspaceHeader
        active="Settings"
        csrf={data.csrf}
        accountName={data.config.accountName}
      />
      <div className="settings-layout">
        <aside className="settings-sidebar">
          <div className="nav-heading">Workspace settings</div>
          <nav aria-label="Settings sections">
            {Object.entries(settingsTabs)
              .filter(([key]) => key !== 'users' || data.users !== undefined)
              .map(([key, item]) => (
                <a
                  key={key}
                  href={'/monitor/settings?section=' + key}
                  aria-current={tab === key ? 'page' : undefined}
                >
                  {item.label}
                </a>
              ))}
          </nav>
          <div className="sidebar-note">
            <span className="status-dot" />
            Private workspace
            <p>
              {data.users !== undefined
                ? 'Multi-user server'
                : data.config.accountName === 'owner'
                  ? 'Single-user server'
                  : 'Member account'}
            </p>
          </div>
        </aside>
        <main className="settings-main">
          <div className="page-heading">
            <div className="eyebrow">
              SETTINGS / {current.label.toUpperCase()}
            </div>
            <h1>{current.title}</h1>
            <p>{current.description}</p>
          </div>
          {message && (
            <p className="notice" role="status">
              {message}
            </p>
          )}
          {tab === 'users' && data.users && (
            <UsersSettings
              users={data.users}
              csrf={data.csrf}
              passkeyConfirmed={data.passkeyConfirmed}
            />
          )}
          {tab === 'overview' && <OverviewSettings {...data} />}
          {tab === 'security' && <SecuritySettings {...data} />}

          {tab === 'access' && <AccessSettings {...data} />}
          <footer className="settings-footer">
            <span>Finance MCP · Personal workspace</span>
            <span>Changes apply immediately.</span>
          </footer>
        </main>
      </div>
    </PageDocument>
  );
}
