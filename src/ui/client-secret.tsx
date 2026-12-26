import { PageDocument, renderPage } from './document.js';
export function renderClientSecret(id: string, secret: string, name: string) {
  return renderPage(
    <PageDocument title="Client secret · Finance">
      <main className="login client-credentials">
        <script type="module" src="/monitor/client-secret.js" />
        <div data-client-credentials>
          <h1>Save credentials for {name}</h1>
          <p>
            Copy both values into your password manager now. The secret is shown
            only once.
          </p>
          <div className="credential-field">
            <label>
              Client ID
              <input id="client-id" readOnly value={id} />
            </label>
          </div>
          <div className="credential-field">
            <label>
              Client secret
              <input
                id="client-secret"
                type="password"
                readOnly
                autoComplete="off"
                value={secret}
              />
            </label>
          </div>
          <p>
            Enter both values in the app’s OAuth settings. Never paste the
            secret into chat.
          </p>
        </div>
        <a href="/monitor/clients">Done</a>
      </main>
    </PageDocument>,
  );
}
