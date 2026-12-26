import { providerInfo } from '../../providers.js';
import { BankCredentials } from './bank-credentials.js';
import { ProviderMark } from './provider-mark.js';
import { OwnerConfirmation } from '../components.js';
import type { SettingsData, SettingsConfig } from './types.js';

export function SavedBankIntegration({
  profile,
  csrf,
  passkeyConfirmed,
}: Pick<SettingsData, 'csrf' | 'passkeyConfirmed'> & {
  profile: SettingsConfig['profiles'][number];
}) {
  const name = profile.displayName ?? profile.id;
  return (
    <div className="integration-card saved-integration">
      <div className="item-header">
        <div className="integration-identity">
          <ProviderMark provider={providerInfo(profile.company)} />
          <div>
            <h3>{name}</h3>
            <p>{providerInfo(profile.company).name} · Credentials saved</p>
          </div>
        </div>
        <button
          type="button"
          className="danger small-button"
          data-remove-integration
          aria-haspopup="dialog"
          aria-label={`Remove ${name}`}
        >
          Remove
        </button>
      </div>
      <dialog
        className="remove-integration"
        aria-labelledby={`remove-${profile.id}`}
      >
        <h2 id={`remove-${profile.id}`}>Remove {name}?</h2>
        <p>
          This deletes the saved {providerInfo(profile.company).name} login from
          this workspace. Agents will lose access to this profile. Your bank
          account stays open.
        </p>
        <form method="post" action="/monitor/settings/banks">
          <input type="hidden" name="action" value="delete" />
          <input type="hidden" name="profileId" value={profile.id} />
          <input type="hidden" name="company" value={profile.company} />
          <OwnerConfirmation csrf={csrf} passkeyConfirmed={passkeyConfirmed} />
          <div className="button-row">
            <button type="button" data-cancel-remove>
              Cancel
            </button>
            <button className="danger">Remove integration</button>
          </div>
        </form>
      </dialog>
      <details>
        <summary>Manage integration</summary>
        <form method="post" action="/monitor/settings/banks">
          <input type="hidden" name="profileId" value={profile.id} />
          <input type="hidden" name="company" value={profile.company} />
          <label>
            Display name
            <input
              name="displayName"
              defaultValue={name}
              required
              maxLength={80}
            />
          </label>
          <BankCredentials company={profile.company} />
          <OwnerConfirmation csrf={csrf} passkeyConfirmed={passkeyConfirmed} />
          <div className="button-row">
            <button name="action" value="save">
              Replace credentials
            </button>
          </div>
        </form>
      </details>
      <form
        method="post"
        action="/monitor/settings/test"
        data-bank-test={profile.id}
      >
        <input type="hidden" name="profileId" value={profile.id} />
        <OwnerConfirmation csrf={csrf} passkeyConfirmed={passkeyConfirmed} />
        <details className="test-options">
          <summary>
            Advanced<span> · Options enabled</span>
          </summary>
          <div className="test-option">
            <label>
              <input type="checkbox" name="debug" value="on" />
              Save a private debug report
            </label>
            <p>
              {profile.company === 'max'
                ? 'Saves browser events only. Max reports exclude screenshots.'
                : 'Saves browser events and up to 10 screenshots that may show account details.'}{' '}
              Reports are encrypted, expire after 15 minutes, and are never
              shared with agents.
            </p>
          </div>
        </details>
        <button>Test bank connection</button>
        <p className="field-help">
          One login attempt. Financial results are discarded.
        </p>
      </form>
    </div>
  );
}
