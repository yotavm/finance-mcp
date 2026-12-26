import { OwnerConfirmation } from '../components.js';
import type { SettingsData } from './types.js';
export function AccessSettings({
  config,
  csrf,
  passkeyConfirmed,
}: Pick<SettingsData, 'config' | 'csrf' | 'passkeyConfirmed' | 'connections'>) {
  return (
    <>
      <section className="settings-card">
        <div className="card-heading">
          <h2>OAuth clients</h2>
          <p>
            Manage client IDs, secrets and approved connections on the{' '}
            <a href="/monitor/clients">Clients page</a>.
          </p>
        </div>
      </section>
      {config.apiAvailable !== false && (
        <section className="settings-card">
          <div className="card-heading">
            <h2>Direct API token</h2>
            <p>For clients that support a custom Authorization header.</p>
          </div>
          <div className="card-body">
            <span className="status-label">
              {config.apiEnabled !== false ? 'Enabled' : 'Disabled'}
            </span>
            <p>
              Anyone holding the token can read all profiles. Its value is never
              displayed here. Re-enabling restores the same token.
            </p>
            <form method="post" action="/monitor/settings/access">
              <input type="hidden" name="clientId" value="api" />
              <OwnerConfirmation
                csrf={csrf}
                passkeyConfirmed={passkeyConfirmed}
              />
              <button
                name="action"
                value={config.apiEnabled !== false ? 'disable' : 'enable'}
              >
                {config.apiEnabled !== false
                  ? 'Disable API token'
                  : 'Enable API token'}
              </button>
            </form>
          </div>
        </section>
      )}
    </>
  );
}
export function AppPermissions({
  config,
  csrf,
  passkeyConfirmed,
  connections,
}: SettingsData) {
  return (
    <section className="settings-card">
      <div className="card-heading">
        <h2>App permissions</h2>
        <p>
          Disabling an app revokes its shared and workspace connections. Custom
          clients are managed individually above.
        </p>
      </div>
      <div className="card-body">
        {config.clients.map((client) => (
          <div className="saved-item" key={client.client_id}>
            <div className="item-header">
              <div>
                <h3>{client.client_name}</h3>
                <p>
                  {connections[client.client_id] ?? 0} shared approved
                  connection{connections[client.client_id] === 1 ? '' : 's'}
                </p>
              </div>
              <span className="status-label">
                {config.disabledClientIds?.includes(client.client_id)
                  ? 'Disabled'
                  : 'Enabled'}
              </span>
            </div>
            <details>
              <summary>Client details &amp; access controls</summary>
              <dl>
                <dt>Shared client ID</dt>
                <dd>
                  <code>{client.client_id}</code>
                </dd>
                <dt>Allowed return address</dt>
                <dd>{client.redirect_uris.join(', ')}</dd>
              </dl>
              <form method="post" action="/monitor/settings/access">
                <input type="hidden" name="clientId" value={client.client_id} />
                <OwnerConfirmation
                  csrf={csrf}
                  passkeyConfirmed={passkeyConfirmed}
                />
                <div className="button-row">
                  <button
                    name="action"
                    value={
                      config.disabledClientIds?.includes(client.client_id)
                        ? 'enable'
                        : 'disable'
                    }
                  >
                    {config.disabledClientIds?.includes(client.client_id)
                      ? 'Enable app'
                      : 'Disable app'}
                  </button>
                  {!config.disabledClientIds?.includes(client.client_id) && (
                    <button className="danger" name="action" value="revoke">
                      Revoke all app connections
                    </button>
                  )}
                </div>
              </form>
            </details>
          </div>
        ))}
      </div>
      <div className="card-footer">
        <span>Approved apps can read all configured profiles.</span>
        <a href="/monitor">View activity →</a>
      </div>
    </section>
  );
}
