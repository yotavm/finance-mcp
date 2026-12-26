import type { SettingsData } from './types.js';
export function OverviewSettings({
  config,
  connections,
  passkeys,
}: Pick<SettingsData, 'config' | 'connections' | 'passkeys'>) {
  const enabled = config.clients.filter(
    (c) => !config.disabledClientIds?.includes(c.client_id),
  ).length;
  const totalConnections = Object.values(connections).reduce(
    (a, b) => a + b,
    config.workspaceClients?.reduce((sum, c) => sum + c.connections, 0) ?? 0,
  );
  return (
    <>
      <section className="settings-card">
        <div className="card-heading">
          <h2>Get connected</h2>
          <p>
            {
              [
                passkeys.length,
                config.profiles.length,
                totalConnections,
              ].filter(Boolean).length
            }{' '}
            of 3 steps complete
          </p>
        </div>
        <ol className="setup-steps">
          <li>
            <span className="step-number">01</span>
            <div>
              <h3>Secure your workspace</h3>
              <p>
                Create a passkey in 1Password, on your phone, or on a security
                key. Keep your owner key for recovery.
              </p>
              <span className="status-label">
                {passkeys.length
                  ? `${passkeys.length} passkey${passkeys.length === 1 ? '' : 's'} saved`
                  : 'Ready to set up'}
              </span>
            </div>
            <a className="button" href="/monitor/settings?section=security">
              Set up passkeys →
            </a>
          </li>
          <li>
            <span className="step-number">02</span>
            <div>
              <h3>Add a bank profile</h3>
              <p>
                Choose your bank or card provider, enter your credentials
                privately, then run one connection test.
              </p>
              <span className="status-label">
                {config.profiles.length
                  ? `${config.profiles.length} configured: ${config.profiles.map((p) => p.id).join(', ')}`
                  : 'No bank profiles yet'}
              </span>
            </div>
            <a className="button" href="/monitor/integrations">
              Add a bank →
            </a>
          </li>
          <li>
            <span className="step-number">03</span>
            <div>
              <h3>Connect your agent</h3>
              <p>
                Add the MCP URL in Claude or ChatGPT, enter its client
                credentials, and approve the connection.
              </p>
              <span className="status-label">
                {totalConnections} approved connection
                {totalConnections === 1 ? '' : 's'}
              </span>
            </div>
            <a className="button" href="/monitor/clients">
              Manage clients →
            </a>
          </li>
        </ol>
      </section>
      <section className="settings-card">
        <div className="card-heading">
          <h2>MCP endpoint</h2>
          <p>Use this address when adding Finance to an agent.</p>
        </div>
        <div className="card-body">
          <div className="endpoint">
            <code>{config.publicUrl}/mcp</code>
            <span className="status-label">HTTPS</span>
          </div>
          <p className="field-help">
            OAuth approval is required. Your bank passwords are never shared
            with connected agents.
          </p>
        </div>
        <div className="card-footer">
          <span>{enabled} registered apps enabled</span>
          <a href="/monitor/clients">View clients →</a>
        </div>
      </section>
      <div className="help-callout">
        <span className="help-icon" aria-hidden="true">
          i
        </span>
        <div>
          <h3>Read-only bank access</h3>
          <p>
            Each approved app can read this workspace’s profiles at its assigned
            access level. Finance does not provide payment or transfer tools.
          </p>
        </div>
      </div>
    </>
  );
}
