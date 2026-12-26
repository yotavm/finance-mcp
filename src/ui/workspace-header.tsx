import { FinanceBrand, SignOutButton } from './components.js';
export function WorkspaceHeader({
  active,
  csrf,
  accountName,
}: {
  active: 'Activity' | 'Integrations' | 'Clients' | 'Settings';
  csrf: string;
  accountName?: string;
}) {
  return (
    <>
      <div className="app-topbar">
        <a className="wordmark" href="/monitor">
          <FinanceBrand />
          <span className="workspace-separator">/</span>
          <span className="workspace-name">{accountName ?? 'owner'}</span>
        </a>
        <SignOutButton csrf={csrf} compact />
      </div>
      <nav className="app-tabs" aria-label="Workspace">
        {(['Activity', 'Integrations', 'Clients', 'Settings'] as const).map(
          (item) => (
            <a
              key={item}
              href={
                item === 'Activity'
                  ? '/monitor'
                  : '/monitor/' + item.toLowerCase()
              }
              aria-current={item === active ? 'page' : undefined}
            >
              {item}
            </a>
          ),
        )}
      </nav>
    </>
  );
}
