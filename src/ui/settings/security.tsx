import { OwnerConfirmation } from '../components.js';
import type { SettingsData } from './types.js';
export function SecuritySettings({
  csrf,
  passkeyConfirmed,
  passkeys,
}: Pick<SettingsData, 'csrf' | 'passkeyConfirmed' | 'passkeys'>) {
  return (
    <>
      <section className="settings-card">
        <div className="card-heading">
          <h2>Passkeys</h2>
          <p>
            Sign in with your password manager, fingerprint, face or device PIN.
          </p>
        </div>
        <div className="card-body">
          <div className="instruction-box">
            <h3>Create your first passkey</h3>
            <ol>
              <li>
                Give it a name, such as <strong>1Password</strong> or{' '}
                <strong>My phone</strong>.
              </li>
              <li>Enter your recovery access key to confirm it is you.</li>
              <li>Choose a button below and approve the browser prompt.</li>
            </ol>
          </div>
          <form
            method="post"
            action="/monitor/passkeys/register-options"
            data-passkey="register"
          >
            <label>
              Passkey name
              <input
                name="label"
                required
                maxLength={60}
                placeholder="e.g. 1Password or My phone"
              />
            </label>
            <OwnerConfirmation
              csrf={csrf}
              passkeyConfirmed={passkeyConfirmed}
            />
            <div className="button-row">
              <button className="primary" data-provider="1password">
                <span className="onepassword-icon" aria-hidden="true">
                  1P
                </span>
                Create with 1Password
              </button>
              <button>Create a passkey</button>
            </div>
            <p role="status" aria-live="polite" />
          </form>
          <details className="help-details">
            <summary>How does the 1Password button work?</summary>
            <ol>
              <li>
                Install and unlock 1Password in your browser, or enable it as
                your device’s passkey provider.
              </li>
              <li>
                Click <strong>Create with 1Password</strong>. In the passkey
                prompt, choose 1Password and save to your preferred vault.
              </li>
              <li>
                Next time, choose <strong>Sign in with a passkey</strong> on the
                login page.
              </li>
            </ol>
            <p>
              This button starts the standard passkey flow. The browser and your
              password manager choose where the key is saved; this website
              cannot select a vault.
            </p>
            <a
              href="https://support.1password.com/save-use-passkeys/"
              target="_blank"
              rel="noreferrer"
            >
              1Password setup guide ↗
            </a>
          </details>
        </div>
        <div className="card-footer">
          <span>Only the public credential is stored here.</span>
          <span>{passkeys.length} / 10 passkeys</span>
        </div>
      </section>
      <section className="settings-card">
        <div className="card-heading">
          <h2>Saved passkeys</h2>
          <p>Add a second device as backup. Remove keys you no longer use.</p>
        </div>
        <div className="card-body">
          {!passkeys.length ? (
            <div className="empty-state">
              <div className="empty-symbol" aria-hidden="true">
                ⌘
              </div>
              <h3>No passkeys yet</h3>
              <p>Create one above to make your next sign-in easier.</p>
            </div>
          ) : (
            passkeys.map((key) => (
              <div className="saved-item" key={key.id}>
                <div className="item-header">
                  <h3>{key.label}</h3>
                  <span className="status-label">Registered</span>
                </div>
                <details>
                  <summary>Remove passkey</summary>
                  <p>
                    Sessions using this passkey will be signed out. Keep another
                    passkey or your recovery key available.
                  </p>
                  <form
                    method="post"
                    action="/monitor/passkeys/remove"
                    data-passkey="remove"
                  >
                    <input type="hidden" name="id" value={key.id} />
                    <OwnerConfirmation
                      csrf={csrf}
                      passkeyConfirmed={passkeyConfirmed}
                    />
                    <button className="danger">Remove this passkey</button>
                    <p role="status" aria-live="polite" />
                  </form>
                </details>
              </div>
            ))
          )}
        </div>
      </section>
      {passkeys.length > 0 && (
        <section className="settings-card">
          <div className="card-heading">
            <h2>Verify before making changes</h2>
            <p>
              A passkey check confirms settings changes for the next five
              minutes.
            </p>
          </div>
          <div className="card-body">
            <form
              method="post"
              action="/monitor/passkeys/authenticate-options"
              data-passkey="authenticate"
            >
              <input type="hidden" name="csrf" value={csrf} />
              <button>Verify passkey for changes</button>
              <p role="status" aria-live="polite" />
            </form>
          </div>
        </section>
      )}
      <div className="help-callout">
        <span className="help-icon" aria-hidden="true">
          i
        </span>
        <div>
          <h3>Keep your recovery access key safe</h3>
          <p>
            It still provides full owner access. Store it in your password
            manager. Add a backup passkey before changing devices.
          </p>
          <details>
            <summary>Where do I find the owner key?</summary>
            <p>
              On your server, open <code>secrets/client-access.json</code>{' '}
              privately and use the <code>ownerKey</code> value. Never paste it
              into chat or share the file.
            </p>
          </details>
        </div>
      </div>
      <noscript>
        Passkey prompts require JavaScript. Recovery owner-key sign-in remains
        available.
      </noscript>
    </>
  );
}
