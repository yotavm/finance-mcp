import { providers } from '../../providers.js';
import { AddBankDialog } from './add-bank-dialog.js';
import { BankTestDialog } from './bank-test-dialog.js';
import { SavedBankIntegration } from './saved-bank-integration.js';
import { ProviderMark } from './provider-mark.js';
import type { SettingsData } from './types.js';

export function BankIntegrations({
  profiles,
  csrf,
  passkeyConfirmed,
}: Pick<SettingsData, 'csrf' | 'passkeyConfirmed'> & {
  profiles: SettingsData['config']['profiles'];
}) {
  return (
    <div className="bank-integrations">
      <BankTestDialog />
      <AddBankDialog csrf={csrf} passkeyConfirmed={passkeyConfirmed} />
      <div className="integrations-intro">
        <div>
          <h1>Bank integrations</h1>
          <p>Manage your banks, cards and benefits accounts.</p>
        </div>
        <button type="button" className="primary" data-add-bank-open>
          ＋ Add integration
        </button>
      </div>
      <section
        className="integration-section"
        aria-labelledby="saved-integrations-title"
      >
        <div className="integration-section-heading">
          <h2 id="saved-integrations-title">
            Your integrations{' '}
            <span className="integration-count">{profiles.length}</span>
          </h2>
          <p>Manage saved logins and test your connections.</p>
        </div>
        {profiles.length ? (
          <div className="integration-grid">
            {profiles.map((profile) => (
              <SavedBankIntegration
                key={profile.id}
                profile={profile}
                csrf={csrf}
                passkeyConfirmed={passkeyConfirmed}
              />
            ))}
          </div>
        ) : (
          <div className="integration-empty">
            <span className="empty-symbol" aria-hidden="true">
              ＋
            </span>
            <h3>Your first connection starts here</h3>
            <p>
              Choose a provider below, save your login details, then run a
              connection test.
            </p>
            <button type="button" data-add-bank-open>
              Add a bank
            </button>
          </div>
        )}
        <p className="field-help">
          Saved means credentials are configured. Run a test to check access;
          saving never logs in automatically.
        </p>
      </section>
      <section className="integration-section" aria-labelledby="catalog-title">
        <div className="integration-section-heading">
          <h2 id="catalog-title">Explore integrations</h2>
          <p>Connect a bank, credit card or benefits account.</p>
        </div>
        <div className="integration-toolbar">
          <label className="integration-search">
            Search providers
            <input
              type="search"
              placeholder="Search banks and providers…"
              data-provider-search
            />
          </label>
          <label className="integration-category">
            Category
            <select data-provider-category defaultValue="all">
              <option value="all">All providers</option>
              {['Banks', 'Credit cards', 'Benefits services'].map((group) => (
                <option key={group} value={group}>
                  {group}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="field-help" data-provider-count role="status">
          {providers.length} providers available
        </p>
        <div className="integration-grid" data-provider-catalog>
          {providers.map((provider) => {
            const count = profiles.filter(
              (profile) => profile.company === provider.id,
            ).length;
            return (
              <article
                className="integration-card provider-card"
                key={provider.id}
                data-provider-name={provider.name}
                data-provider-category={provider.group}
              >
                <div className="provider-card-top">
                  <ProviderMark provider={provider} />
                  <span className="provider-category">{provider.group}</span>
                </div>
                <h3>{provider.name}</h3>
                <p>
                  {provider.id === 'oneZero'
                    ? 'Connect with your existing long-term authentication token.'
                    : provider.group === 'Credit cards'
                      ? 'Access card accounts and transaction history.'
                      : provider.group === 'Benefits services'
                        ? 'Access your supported benefits account.'
                        : 'Access bank accounts and transaction history.'}
                </p>
                <div className="provider-card-footer">
                  <span className="field-help">
                    {count ? `${count} saved` : 'Read-only access'}
                  </span>
                  <button
                    type="button"
                    data-add-bank-open
                    data-add-bank-provider={provider.id}
                    aria-label={`Add ${provider.name} integration`}
                  >
                    {count ? 'Add another' : 'Connect'}{' '}
                    <span aria-hidden="true">↗</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        <div className="integration-empty" data-provider-empty hidden>
          <h3>No matching providers</h3>
          <p>Try another name or choose a different category.</p>
          <button type="button" data-provider-reset>
            Clear filters
          </button>
        </div>
      </section>
      <div className="help-callout">
        <span className="help-icon" aria-hidden="true">
          i
        </span>
        <div>
          <h3>Your login stays private</h3>
          <p>
            Credentials are encrypted on this server and never shared with
            agents. Connection tests run only when you ask. Complete MFA,
            CAPTCHA or password changes directly with your bank.
          </p>
        </div>
      </div>
    </div>
  );
}
