import { FinanceBrand } from '../components.js';
import { PageDocument, renderPage } from '../document.js';

function RecoveryLogin({ csrf }: { csrf: string }) {
  return (
    <form method="post" action="/monitor/login">
      <input type="hidden" name="csrf" value={csrf} />
      <label htmlFor="ownerKey">Recovery access key</label>
      <input
        id="ownerKey"
        name="ownerKey"
        type="password"
        autoComplete="current-password"
        required
        maxLength={512}
        aria-describedby="key-help"
      />
      <p id="key-help">
        Use your Finance key. Never enter a bank password here.
      </p>
      <button>Sign in</button>
    </form>
  );
}

export function renderLoginPage({
  csrf,
  username = 'owner',
  singleUser = false,
  passkeysEnabled,
}: {
  csrf: string;
  username?: string;
  singleUser?: boolean;
  passkeysEnabled: boolean;
}) {
  return renderPage(
    <PageDocument title="Sign in · Finance" className="signin-page">
      <main className="login">
        <div className="signin-brand">
          <FinanceBrand />
        </div>
        <section>
          <h1>Sign in</h1>
          {!singleUser && (
            <details className="workspace-switch">
              <summary>
                <strong>{username}</strong>
                <span>Switch workspace</span>
              </summary>
              <form method="get" action="/monitor/login">
                <label>
                  Workspace username
                  <input
                    name="user"
                    placeholder="Enter username"
                    autoComplete="username"
                    maxLength={40}
                    required
                  />
                </label>
                <button>Continue</button>
              </form>
            </details>
          )}
          {passkeysEnabled ? (
            <>
              <form
                method="post"
                action="/monitor/passkeys/authenticate-options"
                data-passkey="authenticate"
              >
                <input type="hidden" name="csrf" value={csrf} />
                <button>
                  <svg
                    width="19"
                    height="19"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <circle cx="8" cy="7" r="4" />
                    <path d="M2 21v-2a6 6 0 0 1 10-4.5" />
                    <circle cx="18" cy="12" r="3" />
                    <path d="M18 15v7m0-3h2" />
                  </svg>
                  Sign in with a passkey
                </button>
                <p role="status" aria-live="polite" />
              </form>
              <details className="recovery-login">
                <summary>Use a recovery key</summary>
                <RecoveryLogin csrf={csrf} />
              </details>
            </>
          ) : (
            <>
              <RecoveryLogin csrf={csrf} />
              <details className="first-signin">
                <summary>Where do I find my key?</summary>
                <p>
                  {username === 'owner' ? (
                    <>
                      On the server, open{' '}
                      <code>secrets/client-access.json</code> privately and copy
                      the <code>ownerKey</code> value.
                    </>
                  ) : (
                    <>
                      Use the key your workspace administrator gave you. If you
                      lost it, ask them for a replacement.
                    </>
                  )}
                </p>
                <p>
                  After signing in, add a passkey in{' '}
                  <strong>Settings → Security</strong> for next time.
                </p>
              </details>
            </>
          )}
        </section>
      </main>
    </PageDocument>,
  );
}
export function renderLoginError() {
  return renderPage(
    <PageDocument title="Sign in · Finance">
      <main className="login">
        <h1>Couldn’t sign in</h1>
        <p>Check your workspace and recovery key, then try again.</p>
        <a href="/monitor/login">Return to sign in</a>
      </main>
    </PageDocument>,
  );
}
