import { providers } from '../../providers.js';
import { BankCredentials } from './bank-credentials.js';
import { OwnerConfirmation } from '../components.js';

export function AddBankDialog({
  csrf,
  passkeyConfirmed,
}: {
  csrf: string;
  passkeyConfirmed?: boolean;
}) {
  return (
    <dialog
      id="add-bank-dialog"
      aria-labelledby="add-bank-title"
      aria-describedby="add-bank-description"
    >
      <div className="row">
        <h2 id="add-bank-title">Add a bank</h2>
        <button type="button" data-add-bank-close aria-label="Close add bank">
          Close
        </button>
      </div>
      <p id="add-bank-description">
        Choose a provider, give this connection a name, then enter your bank
        credentials. Saving does not log into your bank.
      </p>
      <form method="post" action="/monitor/settings/banks">
        <input type="hidden" name="action" value="create" />
        <label>
          Bank or card provider
          <select name="company" required defaultValue="" data-bank-provider>
            <option value="" disabled>
              Choose a provider
            </option>
            {['Banks', 'Credit cards', 'Benefits services'].map((group) => (
              <optgroup key={group} label={group}>
                {providers
                  .filter((p) => p.group === group)
                  .map((p) => (
                    <option
                      key={p.id}
                      value={p.id}
                      data-fields={p.fields.join(' ')}
                    >
                      {p.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <fieldset data-bank-fields disabled hidden>
          <label>
            Display name
            <input
              name="displayName"
              required
              maxLength={80}
              autoComplete="off"
              data-bank-name
            />
            <span className="field-help">
              We suggest a name after you choose a provider. You can change it.
            </span>
          </label>
          <p className="field-help" data-one-zero-help hidden>
            One Zero requires an existing long-term authentication token.
            SMS-code enrollment is not available here.
          </p>
          <div data-bank-login-fields>
            <BankCredentials dynamic />
          </div>
          <OwnerConfirmation csrf={csrf} passkeyConfirmed={passkeyConfirmed} />
          <div className="button-row">
            <button type="button" data-add-bank-close>
              Cancel
            </button>
            <button type="submit" className="primary">
              Save bank
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}
