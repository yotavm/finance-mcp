import type { UserSummary } from '../../users.js';
import { OwnerConfirmation } from '../components.js';
import { PageDocument, renderPage } from '../document.js';

export function UsersSettings({
  users,
  csrf,
  passkeyConfirmed,
}: {
  users: UserSummary[];
  csrf: string;
  passkeyConfirmed?: boolean;
}) {
  return (
    <section className="settings-card">
      <div className="card-heading">
        <h2>Server users</h2>
        <p>
          Each user has private bank profiles, passkeys, activity and agent
          authorization. Creating an account does not share your bank profiles.
        </p>
      </div>
      <div className="card-body">
        <form method="post" action="/monitor/settings/users">
          <input type="hidden" name="action" value="create" />
          <label>
            Username
            <input
              name="id"
              required
              pattern="[a-z][a-z0-9_-]{0,39}"
              maxLength={40}
              placeholder="e.g. alex"
            />
          </label>
          <label>
            Display name
            <input name="name" required maxLength={80} />
          </label>
          <OwnerConfirmation csrf={csrf} passkeyConfirmed={passkeyConfirmed} />
          <button>Create user</button>
        </form>
        {users.map((user) => (
          <div className="saved-item" key={user.id}>
            <h3>{user.name}</h3>
            <p>
              {user.id} · {user.enabled ? 'Enabled' : 'Disabled'}
            </p>
            <a href={'/monitor/login?user=' + user.id}>Open user sign-in</a>
            <form method="post" action="/monitor/settings/users">
              <input type="hidden" name="id" value={user.id} />
              <input
                type="hidden"
                name="action"
                value={user.enabled ? 'disable' : 'enable'}
              />
              <OwnerConfirmation
                csrf={csrf}
                passkeyConfirmed={passkeyConfirmed}
              />
              <button className={user.enabled ? 'danger' : undefined}>
                {user.enabled ? 'Disable user & revoke access' : 'Enable user'}
              </button>
            </form>
            {user.enabled && (
              <form method="post" action="/monitor/settings/users">
                <input type="hidden" name="id" value={user.id} />
                <input type="hidden" name="action" value="reset" />
                <OwnerConfirmation
                  csrf={csrf}
                  passkeyConfirmed={passkeyConfirmed}
                />
                <button>Reset recovery key &amp; revoke sessions</button>
              </form>
            )}
          </div>
        ))}
        <p>
          Disabling revokes existing OAuth authorization and console sessions. A
          bank request already running may finish. Enabling requires a new
          sign-in and agent connection. User credentials and profiles remain
          saved.
        </p>
        <p>
          Server administrators can access private files on the host. Workspace
          isolation controls application access; it cannot hide files from root
          or Docker administrators.
        </p>
      </div>
    </section>
  );
}
export function renderCreatedUser(id: string, key: string) {
  return renderPage(
    <PageDocument title="User created · Finance">
      <main className="login">
        <h1>User access key</h1>
        <p>
          Save this access key now and share it privately with the user. It is
          shown only in this response; only its hash is stored.
        </p>
        <label>
          Username
          <input readOnly value={id} />
        </label>
        <label>
          Recovery access key
          <input readOnly value={key} autoComplete="off" />
        </label>
        <p>
          The user signs in at{' '}
          <a href={'/monitor/login?user=' + id}>their workspace sign-in</a>,
          creates a passkey, then adds their own bank credentials. For MCP OAuth
          approval, enter this username and access key. Never send the key in an
          agent conversation.
        </p>
        <a href="/monitor/settings?section=users">Return to user management</a>
      </main>
    </PageDocument>,
  );
}
