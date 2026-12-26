# Operator guide

## What it exposes

- `list_bank_profiles`: configured IDs, providers and `sourceType` (bank, credit_card, benefits). All reports include the source type.
- `get_profile_info` explains a profile’s typical data, subscription suitability and possible overlap with other sources. It uses local provider metadata without logging in. It does not verify fields or match settlements against purchases.
- `get_bank_transactions`: balances and transactions returned by the bank scraper, from a supplied date within the last 366 days. Available history and balance fields depend on the bank.

- `get_financial_overview` fetches the requested `profileIds` sequentially. It keeps totals separate by profile and currency because bank settlements can duplicate card purchases. Full access also returns balances as reported by the provider.
- `get_spending_summary` summarizes gross debits by provider category, credits (including refunds), and net flow for one profile. Transfers and card payments count as debits. Uncategorized transactions stay uncategorized.
- `compare_periods` compares gross debits for two non-overlapping ranges in one fetch. Supply `previousStartDate`, `previousEndDate`, `startDate` and optionally `endDate`. A zero baseline gives a null percentage.
- `detect_subscriptions` estimates monthly and annual costs, next payment dates and price changes by merchant, account and currency. It looks for three regular weekly, monthly or quarterly charges, or two annual charges. Default history is 120 days. Annual detection needs both payments within the available 366-day window. Repeated purchases can be false positives. Installments and pending charges are excluded. Overdue candidates do not count toward projected costs. No cancellation actions are available.
- `search_transactions` matches literal text in descriptions including Hebrew. It returns totals and the newest 25 matches by default (maximum 100).

Analysis tools accept `profileId` (overview uses `profileIds`), `startDate` and optional `endDate` inclusive in Asia/Jerusalem. They process completed charges in memory, using purchase dates or processing dates for installments. Excluded pending and invalid rows are counted. Results depend on available provider history. The server does not cache financial data. The MCP instructions and all tool descriptions ask agents to use results only for the current request, for at most 15 minutes, without storing or forwarding them. Financial results carry UTC `fetchedAt` and `useBy` timestamps and a handling reminder. The deadline is advisory. Token expiration controls future access and cannot erase delivered data or provider chat history.

Under **Clients → Manage client**, choose summaries only, summaries plus subscription merchants, or full read access (also enables balances, search and raw transactions). The first level includes profiles, overview, spending and comparison. New workspace clients default to summaries. Existing clients, shared registrations and direct API access retain full read access. Changing a workspace client's level revokes its grants and requires reconnecting. Summaries can still reveal individual amounts in small date ranges.

No payments, transfers, credential-management tools, database of transactions, background polling, or automatic login retries. A scrape may take up to 90 seconds; clients need a suitable request timeout. Only one scrape runs at a time, with a 60-second cooldown per profile after every attempt. MFA, CAPTCHA, password expiry, bank outages and upstream website changes can prevent a scrape. Resolve challenges directly with the bank before trying again.

## Providers and login fields

The provider picker uses the installed library’s catalog: Hapoalim, Leumi, Mizrahi, Discount, Mercantile, Otsar Hahayal, Max, Visa Cal, Isracard, Amex, Union, Beinleumi, Massad, Yahav, Pagi, One Zero, Beyahad Bishvilha and Behatsdaa. The final two are benefits services, grouped separately.

The add-bank dialog reveals each provider’s required fields: username/user code/ID, password, and where applicable identification code, last six card digits or national ID. One Zero uses email, password and an existing long-term authentication token; interactive SMS enrollment is not implemented. Unsupported credential fields are rejected, and changing provider clears previously entered credentials. All login fields remain encrypted together in the tenant database and are never returned to an agent.

Provider availability follows israeli-bank-scrapers-core 6.13.3. Constructor smoke checks cover all catalog entries without contacting their websites; they do not verify live bank logins. Upstream website changes, legacy brands and MFA can still prevent a connection. The per-workspace limit remains 10 profiles.

## Local setup

Use the [Docker deployment guide](deploy.md) for the initial setup and trusted proxy configuration. Run commands from the repository root.

`setup` creates a `secrets/` directory with mode `0700`, and secret files with mode `0600`. It refuses to overwrite an existing setup and never prints credentials:

- `finance.env`: server configuration, hashes of the owner key and optional API token, OAuth client secrets, and bank credentials.
- `credentials.key`: 32-byte master key for tenant credential encryption. It is mounted separately and read-only; never regenerate it for an existing database.
- `client-access.json`: the generated owner key, API token, and Claude/ChatGPT client IDs and secrets. This file is **not mounted into the container**. Open it locally, copy the values into your password manager and client settings, and protect it like a password.

`banks` opens a private local editor for the administrator’s profiles and saves them through encrypted tenant storage. It never writes new bank credentials to the bootstrap environment. The editor file is removed afterward. Use an editor without cloud sync or persistent backup files. Stop the application before using this offline helper; web settings update the running service directly.

The server reads the env file directly with Node's parser. It does not export bank secrets into its process environment. File permissions protect access by other ordinary users; **the file is plaintext**, and the server user, root and Docker administrators can read it. Use encrypted disks/backups and keep `secrets/` out of shared folders. It is excluded from Git and the Docker build context.

After changing secrets, use a **recreate**, since Docker binds the file inode:

```sh
docker compose up -d --force-recreate
```

The current UID/GID defaults are `1000:1000`, override these for your host. Set `FINANCE_UID` and `FINANCE_GID` in the nonsecret project `.env` if the host owner differs. Never put bank credentials in Portainer stack environment fields or Compose `environment`/`env_file` entries.

## Private user workspaces

In multi-user mode, sign in to the administrator account (username **owner**) and open **Settings → Users**. Create a username and display name. The response displays a generated recovery access key once; share it privately and store it in a password manager. Only its SHA-256 hash is stored. Usernames cannot be changed or reused by creating another account.

Users open **/monitor/login?user=USERNAME**, sign in with their own recovery key, create their own passkeys, and add their own bank/card profiles. They start with no bank profiles. Browser sessions expire after 15 minutes, without sliding renewal. Once platform initialization has completed, a missing tenant database or tenant binding fails startup rather than recreating default permissions. The workspace selection cookie only chooses a workspace; a separate random server-side session authenticates it. Switching workspace does not grant access.

All users connect agents to the same **/mcp** endpoint using the registered app client ID/secret. OAuth consent asks for their **username and recovery access key**; the administrator uses username owner. Each access token and grant belongs to that account. Token identity, not the workspace cookie or a tool argument, selects the bank credentials. Passkeys currently sign into the console; OAuth consent still requires the recovery key. The legacy direct API token remains limited to the administrator's profiles and is not issued to members.

Accounts are recorded in **private-settings/platform.sqlite** (usernames, display names, status, recovery-key hashes and opaque tenant IDs). Each account, including owner, has **private-settings/tenants/<internal-id>/finance.sqlite** containing bank profiles, passkeys, app-access settings and bounded audit metadata. Storage uses Node’s built-in SQLite API with parameterized queries. Each table is defined once in the versioned SQL, shared by all tenants. Versioned, transactional SQL initializes each database and rejects unsupported newer schema versions.

Bank usernames/passwords in these databases use **AES-256-GCM**, with tenant-derived keys and authenticated profile identity. The master key is **secrets/credentials.key**, separately mounted read-only at **/run/secrets/credentials.key** via CREDENTIALS_KEY_FILE. Metadata and public passkey records are not encrypted. Production deployment requires this key to exist; run **npm run storage:key** on the host before Compose. Missing, malformed or wrong keys fail startup rather than being replaced. Host root and Docker administrators can access the key and databases; this is not protection from host administrators.

Existing JSON settings, user records and passkeys are imported automatically on first startup. Legacy audit databases are copied once when their mounts are available. Imports are transactional per tenant, resumable, and never overwrite a completed tenant from stale JSON. Existing credentials, recovery hashes and passkeys are preserved. Protect legacy plaintext files and backups separately after migration.

For backup, stop the service and copy platform.sqlite and the entire tenants directory together; preserve file permissions. Back up the encryption key separately in a password manager or encrypted backup. Restoring databases without the original key will not recover bank credentials. Do not rotate the key by deleting/regenerating it; rotation requires a separate re-encryption migration. Before the first cutover, retain the previous container image. After new SQLite writes, rolling back an old image requires reconciling those writes first; legacy files are a cutover snapshot, not a live mirror.

**Disable user** blocks new requests and revokes their grants and console sessions. **Reset recovery key** shows a replacement once and revokes existing sessions/grants; enrolled passkeys remain. Enabling an account does not restore old sessions or tokens. A bank request already running may finish. App connection counts/revocation and activity pages are scoped to the current account. One scrape may run across the entire server at a time, with separate per-user/profile cooldowns. Restarting revokes OAuth grants for every account.

Bank profiles have an editable display name and a separate stable internal ID. Choose **Integrations → Add integration**, select your provider, then edit the generated name if desired. Names are returned alongside IDs by list_bank_profiles; credentials are not. Closing the dialog clears entered credentials. Tenant schema version 2 adds the display_name column transactionally; existing profile IDs, credentials and access settings are preserved. Platform schema remains version 1. An older application that only supports tenant schema version 1 cannot open upgraded files; restore a consistent platform/tenant backup when rolling back.

## Claude and ChatGPT

The service uses the established `oidc-provider` library for authorization code flow, mandatory PKCE S256, exact registered redirect URIs, short-lived resource-bound access tokens, rotating refresh tokens, and revocation. Each OAuth grant belongs to a specific user; clients can read only that user’s configured profiles. There is no public client registration.

**Claude:** Add a custom connector with URL `https://finance.example.com/mcp`. Choose OAuth and **Use your own OAuth client**. In **Clients → New client**, enter a name, select Claude and choose **Create client**. Save the new client ID and one-time secret together. The workspace stores the pair encrypted in SQLite. **Revoke client** disconnects this pair and allows you to create a replacement. The shared `finance-claude` ID still uses its original server secret. Its callback is `https://claude.ai/api/mcp/auth_callback`. Follow the sign-in page and enter your Finance username and recovery access key. [Official Claude instructions](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp).

**ChatGPT:** Add a custom MCP server in ChatGPT's plugin/connector settings using that same URL and OAuth. Supply the `finance-chatgpt` ID and its generated secret. Use scopes `bank:read offline_access` (and `openid` if the client offers it). The issuer advertises RFC 9207 support and includes `iss` in authorization responses; the configured callback is `https://chatgpt.com/connector_platform_oauth_redirect`. Check the exact callback shown by your account; if different, update that client's `redirect_uris` in `secrets/finance.env`, recreate, and retry. Availability depends on your account and workspace policy. [Official setup](https://developers.openai.com/api/docs/guides/custom-mcp-server) and [authentication requirements](https://developers.openai.com/plugins/build/auth).

On the consent page, verify the client and return address before entering your owner key. The browser sends it only to this service. Claude/ChatGPT receive OAuth tokens, not the owner key or bank passwords. Transaction data returned by tools is visible to the connected AI service and its conversation retention policy.

OAuth access tokens last **15 minutes** and refresh grants up to **24 hours**. OAuth state uses a bounded in-memory SQLite store; **restarting the service revokes all OAuth sessions and requires reconnecting clients**. This deliberate single-process design avoids a persistent token database. Do not scale this stack to multiple replicas.

For clients that support a custom header, including local MCP tools:

```text
Authorization: Bearer <apiToken from client-access.json>
```

The optional API token is a separate 256-bit credential, stored only as a SHA-256 digest by the service; it does not expire until rotated. It has the same profile access as the owner. Never put it in the URL. **Muse compatibility is unverified**: its public website did not document custom MCP connection settings. Use OAuth or the header option only if its integration UI supports it.

An ordinary SSH tunnel can serve a client running on your own computer. It does not by itself make a local endpoint reachable to a hosted agent. The Cloudflare HTTPS endpoint is the common connection point for these clients.

## Owner passkeys

Open **https://finance.example.com/monitor/settings** and sign in once with your Finance owner key. Choose **Security** in the settings sidebar. Under **Passkeys**, enter a name such as “My phone”, enter the recovery owner key, and select **Create with 1Password** or **Create a passkey**. Follow your browser/device prompt to save it to your phone, computer, password manager or compatible security key. Use fingerprint, face or device PIN when asked. You do not generate, copy or send a private key yourself. Add a second passkey on another device for recovery.

On later visits choose **Sign in with a passkey**. In Settings, **Verify passkey for changes** allows changes for the rest of the 15-minute console session without entering the owner key again. Registration itself also verifies the new passkey and confirms changes for the remainder of that session. Sessions expire 15 minutes after sign-in, without sliding renewal. Removing a passkey signs out browser sessions that used it; MCP OAuth grants remain separately managed under app access.

**Keep the owner key protected:** it remains a full-access recovery login, so passkeys do not make a stolen recovery key harmless. Store it in a password manager and keep it out of chat. MCP clients still use their separate OAuth/API credentials; the OAuth consent form currently still uses the owner key.

Passkeys are bound to this exact HTTPS hostname. The server stores public credential IDs/keys, counters and device names in the account’s private tenant SQLite database (mode 0600); private signing keys and biometrics remain with your authenticator. Registration/authentication require verified origin, RP ID, device user verification, session-bound CSRF and single-use five-minute challenges. Only a current owner session plus the recovery key or a recent passkey check can enroll/remove keys. Recovery owner-key forms still work without JavaScript; passkey prompts need JavaScript and a supported secure-context browser. The browser libraries/scripts are served locally under the existing CSP.

## Settings navigation and 1Password

Use the **Light mode / Dark mode** button at the lower right of the login, activity and settings pages to switch appearance. Your browser remembers only this nonsecret preference in localStorage; no credentials or financial data are stored there. Dark remains the default.

The console has Activity, Integrations, Clients and Settings. Clients supports multiple named Claude, ChatGPT and custom OAuth pairs per workspace. Custom apps require an exact HTTPS callback URL, PKCE and client_secret_post. Each secret appears once and is encrypted in the workspace database. Revoking a pair disconnects only that client. Settings includes **Overview** (setup checklist and MCP URL), **Security** (passkeys and recovery), and **App access** (direct API token and a link to Clients). Each section has a direct link, for example `/monitor/settings?section=security`; unknown section names safely show Overview. Successful actions return to the relevant section.

The **Create with 1Password** button on Security starts the existing WebAuthn registration flow; it does not call a proprietary API or force a vault. Install/unlock the browser extension or enable 1Password as your device's passkey provider, enter a passkey name and confirm your owner identity, then select 1Password in the prompt and save. If it does not appear, check that 1Password offers to save passkeys, or use **Create a passkey** to choose another device. See [1Password's official guide](https://support.1password.com/save-use-passkeys/). Physical 1Password enrollment must be completed by the owner and is not verified by the automated tests.

## Owner settings: banks and access

Open **https://finance.example.com/monitor/settings**, or choose **Settings** from the monitor. Sign in with your Finance owner key. Every change and connection test requires that key or a passkey verified during the current 15-minute console session, in addition to the signed browser session, CSRF token and same-origin checks. MCP bearer/OAuth tokens cannot open or modify settings.

- **Who has access:** view the registered Claude/ChatGPT client IDs, allowed callback addresses, enabled status and active approved grant counts. Enable or disable each app, or revoke all its OAuth connections. Disabling revokes access/refresh tokens and grants and blocks future MCP requests; a request already running may finish. Re-enabling requires a new approval. Each workspace manages its own app connections. Account permissions apply to all profiles within that workspace; there is no sharing between users. New OAuth client registration remains in the private bootstrap configuration.
- **Direct API token:** enable/disable its access immediately. Re-enabling restores the same token. To replace a compromised token, use the local rotation command below; disabling alone does not create a new token. Its value is never displayed on the page.
- **Your bank profiles:** add bank/card profiles, replace credentials, or remove a profile. Usernames/passwords are never filled back into responses. Saving validates and persists configuration without contacting the bank. All enabled, approved clients can read all configured profiles.
- **Test bank connection:** this separate, explicit button performs one real scrape for the selected profile, using today's Jerusalem date. Only success or a fixed safe error code is displayed; financial results are discarded and not stored. The same single-scrape lock, 90-second timeout and per-profile cooldown apply. Resolve MFA, CAPTCHA and password problems directly with the bank before trying again. After the test, the server redirects to a one-time status message; refreshing that page does not rerun the scrape.
- **Max standard sign-in** uses the updated connector for agents and normal connection tests. Screenshots are disabled for this flow because the page may contain private JSON. The optional interactive website test uses the separately pinned 6.13.0 connector. There is no automatic fallback or additional login attempt.
- **Max** uses the standard connector. Advanced offers the same private debug report option as other banks. Max reports include events only and omit screenshots.
- **Private debug reports (opt-in):** before a connection test, select “Save a private debug report for this test.” Open **View log and screenshots** or **Recent private debug reports** on Integrations. The report includes up to 2,000 events with relative timestamps, scraper phases, request numbers, methods, resource types, HTTP statuses, failures and console warning/error categories. Download the event log as JSON without images. Up to 10 viewport captures are attempted on page loads, login transitions, five-second intervals and before cleanup, including successful tests. Standard form controls and embedded frames are masked. Other visible content may contain account details. Reports are encrypted in that user's tenant SQLite database using the separate master key; only signed-in users of that workspace can open them. They are never returned through MCP. Access expires after 15 minutes; cleanup runs every minute and on access/startup, with at most three reports per workspace. Use “Delete debug report now” to remove one earlier. SQLite deletion is not secure erasure and offline backups may retain encrypted copies; avoid backing up temporary reports. No HTML, cookies, request bodies, full URLs or raw upstream errors are retained. A stopped worker retains events already sent to the server. API-only providers, page changes and early failures may leave no screenshots. Debug consent resets after each test; transaction results are still discarded.

The settings page is React rendered on the server using ordinary POST forms. Settings writes commit as SQLite transactions before publishing changes to the running service. Databases live in the private /run/finance-settings mount, with files 0600 and directories 0700. Successful web changes need no restart. The bootstrap environment remains read-only and client-access.json is not mounted. Once imported, tenant SQLite data is authoritative, including an empty profile list. The private directory is excluded from Git, formatting and Docker builds.

For a new deployment, create the host directory first with `install -d -m 700 private-settings` and keep its owner consistent with `FINANCE_UID`/`FINANCE_GID`. Portainer must bind this directory using an absolute host path, writable only by the MCP user. Do not mount the whole `secrets/` directory or expose settings files through a static route. Offline CLI edits still need a recreate to update the process.

Settings changes and connection-test outcomes appear in audit logs without usernames, passwords, tokens or financial results. OAuth tokens and active grant counts remain in memory and are reset on restart.

## Usage and security monitor

Open **`https://finance.example.com/monitor`**. Sign in with the Finance **owner key** from your local password manager / `secrets/client-access.json`. Bank passwords, API bearer tokens and Claude/ChatGPT OAuth tokens cannot open the dashboard.

The page shows last-24-hour MCP requests, tool calls, access denials, scrape errors, hourly activity and recent events. Filter by event type or follow **Older events** to browse retained history. It refreshes every 30 seconds. Times are UTC. Client labels distinguish Claude, ChatGPT, other OAuth clients, API tokens and owner activity.

The monitor uses separate server-side sessions, Secure/HttpOnly/SameSite cookies, CSRF checks and a login rate limit. Anonymous traffic is limited per visitor network address (120 requests/minute, IPv6 grouped by subnet); authenticated traffic has a separate 120/minute allowance per verified client category. Failed owner logins are limited to ten per visitor address per fifteen minutes. Correct owner credentials still require a valid session, CSRF token and Origin, and are not blocked by exhausted anonymous login limits. Private health probes have no shared public request quota. Sessions expire after 15 minutes and are revoked on logout or a restart. Use the configured HTTPS hostname to sign in; For private health checks, run `docker compose exec -T mcp node -e "fetch('http://127.0.0.1:3847/healthz').then(async r=>console.log(r.status))"`. The host-to-container bridge is not a trusted proxy.

Operational audit events persist in the Docker **`finance_audit-data`** volume (`/app/data/audit.sqlite`, mode `0600`). Retention is **30 days**, capped separately at **8,000 owner/authenticated/service events** and **2,000 anonymous summaries**; cleanup occurs on writes and dashboard reads. Anonymous traffic cannot evict owner/client events. Anonymous events are grouped into bounded in-memory buckets and written at most once per minute under incoming traffic, or when the owner reads the dashboard or the service shuts down gracefully. The **Count** column preserves represented request totals. Unflushed summaries can be lost on a crash; anonymous summaries omit peer addresses and durations. The writable volume contains only audit metadata. Bank results and OAuth tokens are still not persisted. For local development, `AUDIT_DB_PATH` defaults to `data/audit.sqlite`, excluded from Git and Docker builds.

Only fixed event names, verified client categories, safe outcome/error codes, HTTP statuses, durations and direct network-peer IP addresses are recorded. Passwords, tokens, cookies, headers, query strings, tool arguments and financial payloads are excluded. Only the exact tunnel address in `TRUSTED_PROXY_IPS` may supply `CF-Connecting-IP` and the original `X-Forwarded-Proto`. These headers determine anonymous rate limits and HTTPS enforcement; arbitrary forwarded headers from other peers are ignored. Visitor addresses are not stored. The network-peer column on authenticated events normally identifies the tunnel container. The monitor does not send alerts and is not a tamper-proof audit service; server/Docker administrators can change its files. Retention limits also apply to any usage counts displayed.

If the tunnel is recreated or its address changes, verify its address and update `TRUSTED_PROXY_IPS` in Compose before recreating the MCP. Do not trust the whole Docker subnet or arbitrary client-supplied forwarding headers. Misconfigured proxy addresses fail closed.

The same-host referrer policy preserves browser `Origin` headers for form CSRF validation while suppressing referrers to other origins. Audit-write failures make `/healthz` report `503` and are flagged by the monitor when the database remains readable.

## Docker and Portainer

`docker compose up -d --build` builds and starts the stack. Portainer can view/manage the resulting containers. For a Portainer-owned stack, build `finance-mcp:local` on this Docker host first, then deploy the Compose file with `build` removed and **absolute host paths** for `secrets/finance.env`, `private-settings/` and `deploy/chromium-seccomp.json`. Do not run a second copy on port `3847` alongside the CLI-managed stack.

The container runs as an ordinary user, with a read-only root filesystem, temporary browser profiles on tmpfs, memory/PID/CPU limits, all capabilities dropped, and no privilege escalation. Its seccomp policy permits the user-namespace operations Chromium needs while keeping the Chromium sandbox enabled. No Docker socket is mounted. Each scrape gets a separate worker and browser profile; output/errors are filtered, and the worker/browser are terminated on timeout or disconnect. Linux is required for process-tree cleanup.

Browser verification (no bank contacted):

```sh
docker compose run --rm --no-deps \
  -v "$PWD/scripts/browser-smoke.ts:/app/browser-smoke.ts:ro" \
  mcp node /app/browser-smoke.ts
# Repeat with --windowed appended to test Chromium on the virtual display.
```

This checks sandboxed Chromium and both scraper constructors. It must pass on a new server. Do not work around failure by adding `--no-sandbox` or `privileged`.

## Maintenance

- Rotate the optional API token: `npm run token`, then recreate the container. The new value is in `secrets/api-token.txt`; update your clients and remove the obsolete value from your password manager.
- Revoke OAuth sessions: restart the service. Remove/rotate a compromised client's secret in `finance.env` before restarting. The separate API token is unaffected by an OAuth-session reset.
- If the owner key is compromised, generate a new 32-byte random key locally, replace `OWNER_KEY_SHA256` with its SHA-256 hex digest, and recreate. Do not use a human-chosen password with this fast hash.
- Update dependencies intentionally, run `npm run check`, `npm test`, `npm audit --omit=dev`, rebuild with `--pull`, and rerun the browser smoke test. The lockfile pins npm dependencies; rebuilding refreshes Debian's Chromium security updates.
- `puppeteer-core` is explicitly overridden to **25.17.0** because the scraper's 24.x dependency tree had reported vulnerabilities. Imports/browser startup are tested; real-bank compatibility still needs your first live scrape. Revisit this override when upstream updates.
- `/healthz` verifies process liveness and the last audit-write status, not bank availability or successful login. No bank data or passwords are logged or intentionally stored. OAuth metadata/login routes are public; `/mcp` and the monitor each require their appropriate authentication.

## Later: Vault / OpenBao

Vault integration is deliberately deferred, as requested. [OpenBao](https://openbao.org/docs/) is an open-source option. An agent can later authenticate to OpenBao/Vault and render the same private env file into a protected mount; the application can retain its current credential boundary. Configure least-privilege secret access, rotation and restart/reload behavior when adding that service. Nothing here currently contacts Vault or OpenBao.

## Code map and verification

`config.ts` validates secrets/config; `oauth.ts` handles identity/consent through the OAuth library; `oauth-store.ts` stores expiring grants; `app.ts` protects HTTP/MCP; `mcp.ts` defines tools and scrape limits; `scrape.ts`/`scrape-worker.ts` isolate bank scraping. `audit.ts` bounds and validates operational logs; `monitor.ts` serves the account dashboard. Tests exercise HTTP guards, MCP calls, configuration, worker failure/timeouts, OAuth, monitor sessions, audit privacy and retention using fake credentials.

The [Ponytail skill](https://github.com/DietrichGebert/ponytail/blob/main/skills/ponytail/SKILL.md) guided implementation: reuse the SDK and OAuth provider, keep bank access narrow, and test the security boundaries. Live bank logins and real Claude/ChatGPT/Muse connections are separate deployment checks, not claimed by the local tests.

## Code layout

The server renders React pages without sending private configuration to view components. Routes validate requests and call services; views receive only the fields they display.

- `src/monitor.ts`: owner sessions and monitor/login/logout routes.
- `src/settings.tsx`: bank/access settings request handlers and safe view-data projection.
- `src/settings-view.tsx`: settings layout and selection of the current section.
- `src/ui/settings/`: separate Overview, Security, Bank profiles and App access components, navigation and public view types.
- `src/ui/monitor/`: monitor page, activity chart, events table and login views.
- `src/ui/components.tsx` and `document.tsx`: shared header/action group, sign-out form, owner confirmation, theme control and HTML shell.
- `src/ui/styles/`: formatted base/monitor and settings styles; `src/styles.ts` combines them.
- `src/ui/assets.ts`: fixed public CSS/JavaScript routes, with no private-directory serving.
- `src/theme-browser.ts`: browser appearance preference only.
- `src/passkey-browser.ts` and `src/passkeys.ts`: browser passkey actions and server WebAuthn validation.
- `src/oauth.ts`, `oauth-store.ts`, `http-security.ts`: MCP OAuth, token storage and HTTP trust/rate limits.
- `src/settings-store.ts`, `audit.ts`, `mcp.ts`, `scrape*.ts`: private settings, audit metadata, tools and isolated bank scraper.

Keep server credentials out of view props and HTML. Shared controls preserve the original form actions, CSRF fields and owner verification. The header groups Settings and Sign out with a consistent gap and wraps on small screens.
