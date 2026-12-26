import { accessLabels, type ClientAccess } from '../workspace-clients.js';
import { OwnerConfirmation } from './components.js';
import { PageDocument } from './document.js';
import { WorkspaceHeader } from './workspace-header.js';
import { AppPermissions } from './settings/access.js';
import { AgentGuide } from './settings/agent-guide.js';
import type { SettingsData } from './settings/types.js';

function AccessLevel({ current = 'summary' }: { current?: ClientAccess }) {
  return (
    <label>
      Data access
      <select name="access" defaultValue={current}>
        {Object.entries(accessLabels).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ClientsPage({
  message,
  ...data
}: SettingsData & { message?: string }) {
  const { config, csrf, passkeyConfirmed } = data;
  const clients = config.workspaceClients ?? [];
  const confirmation = (
    <OwnerConfirmation csrf={csrf} passkeyConfirmed={passkeyConfirmed} />
  );
  return (
    <PageDocument title="Clients · Finance">
      <WorkspaceHeader
        active="Clients"
        accountName={config.accountName}
        csrf={csrf}
      />
      <main className="clients-page">
        <script type="module" src="/monitor/clients.js" />
        <div className="page-heading">
          <h1>Clients</h1>
          <p>
            Create a separate OAuth client for each app or device. Each approved
            client can read all bank profiles in this workspace.
          </p>
        </div>
        {message && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
        <section className="settings-card">
          <div className="card-heading">
            <h2>Workspace clients ({clients.length})</h2>
            <p>
              Server URL <code>{config.publicUrl}/mcp</code>
            </p>
          </div>
          <div className="card-body">
            <details id="new-client" open={!clients.length || !!message}>
              <summary>+ New client</summary>
              <form method="post" action="/monitor/settings/clients">
                <input type="hidden" name="action" value="create" />
                <label>
                  Client name
                  <input
                    required
                    name="name"
                    maxLength={60}
                    placeholder="e.g. Claude on my laptop"
                  />
                </label>
                <label>
                  Application
                  <select name="app">
                    {config.clients
                      .filter((c) =>
                        ['finance-claude', 'finance-chatgpt'].includes(
                          c.client_id,
                        ),
                      )
                      .map((c) => (
                        <option
                          key={c.client_id}
                          value={c.client_id}
                          disabled={config.disabledClientIds?.includes(
                            c.client_id,
                          )}
                        >
                          {c.client_id === 'finance-claude'
                            ? 'Claude'
                            : 'ChatGPT'}
                        </option>
                      ))}
                    <option value="custom">Custom app</option>
                  </select>
                </label>
                <div className="callback-field">
                  <label>
                    HTTPS callback URL
                    <input
                      type="url"
                      name="callback"
                      maxLength={2048}
                      placeholder="https://app.example.com/oauth/callback"
                    />
                  </label>
                  <p>
                    Enter the exact return address from an app you trust. The
                    app must support PKCE and client_secret_post.
                  </p>
                </div>
                <AccessLevel />
                <p>Save the secret when it appears. You can’t view it again.</p>
                {confirmation}
                <button className="primary">Create client</button>
              </form>
            </details>
            {clients.map((c) => (
              <article key={c.id} className="client-row">
                <div className="item-header">
                  <h3>{c.name}</h3>
                  <span className="status-label">
                    {!c.enabled
                      ? 'Disabled'
                      : c.connections
                        ? 'Connected'
                        : 'Awaiting approval'}
                  </span>
                </div>
                <p>
                  {c.app === 'custom'
                    ? 'Custom app'
                    : c.app === 'finance-claude'
                      ? 'Claude'
                      : 'ChatGPT'}{' '}
                  · {c.connections} approved{' '}
                  {c.connections === 1 ? 'connection' : 'connections'}
                </p>
                <label>
                  Client ID
                  <input readOnly value={c.id} />
                </label>
                <details>
                  <summary>{accessLabels[c.access]} · Manage client</summary>
                  <form method="post" action="/monitor/settings/clients">
                    <input type="hidden" name="action" value="permissions" />
                    <input type="hidden" name="id" value={c.id} />
                    <AccessLevel current={c.access} />
                    <p>
                      Saving disconnects this client. Reconnect to approve the
                      new permissions.
                    </p>
                    {confirmation}
                    <button>Save access</button>
                  </form>
                  <h4>Callback URLs</h4>
                  {c.redirects.map((uri) => (
                    <p key={uri}>
                      <code>{uri}</code>
                    </p>
                  ))}
                  <form method="post" action="/monitor/settings/clients">
                    <input type="hidden" name="action" value="revoke" />
                    <input type="hidden" name="id" value={c.id} />
                    <p>
                      Revoking permanently removes this ID and secret and
                      disconnects this client. Other clients keep their access.
                    </p>
                    {confirmation}
                    <button className="danger">Revoke client</button>
                  </form>
                </details>
              </article>
            ))}
          </div>
        </section>
        <AppPermissions {...data} />
        <details className="client-guide">
          <summary>How to connect an agent</summary>
          <AgentGuide
            publicUrl={config.publicUrl}
            username={config.accountName}
          />
        </details>
      </main>
    </PageDocument>
  );
}
