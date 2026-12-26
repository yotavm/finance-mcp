<h1 align="center">
  <img src="assets/brand/github.svg" width="100%" alt="Finance MCP — Your money. Your server. Your AI.">
</h1>
<p align="center">
  Ask Claude, ChatGPT or another MCP client about your Israeli bank accounts and cards.<br>
  <strong>Self-hosted</strong> · Read-only tools · OAuth access you can revoke
</p>
<p align="center">
  <a href="docs/deploy.md#deploy-with-docker"><img src="docs/docker-button.svg" alt="Deploy with Docker" width="214"></a>
</p>
<p align="center">
  <a href="#first-connection">First connection</a> ·
  <a href="#what-can-i-ask">Example questions</a> ·
  <a href="#choose-a-workspace-mode">Workspace modes</a> ·
  <a href="docs/operations.md">Operator guide</a> ·
  <a href="SECURITY.md">Security</a>
</p>

## What happens when you ask?

> Which subscriptions on my Max card got more expensive this year?

Finance MCP signs in to Max on your server and checks recurring charges. Your assistant gets likely subscriptions, price changes and estimated renewal dates. Your bank password stays on your server.

You choose what each assistant can access. Start with summaries, enable subscription insights for questions like this one, or grant transaction access when you need individual charges.

Built on [israeli-bank-scrapers](https://github.com/eshaham/israeli-bank-scrapers). The catalog includes Mizrahi, Max, Leumi, Hapoalim, Isracard and [other providers](docs/operations.md#providers-and-login-fields). Login requirements and available history vary. Website changes and verification challenges can interrupt access.

## Choose a workspace mode

Set one line in the project’s local `.env` file. Both modes require authentication.

| Who will use it? | Setting                    | What changes                                                                                              |
| ---------------- | -------------------------- | --------------------------------------------------------------------------------------------------------- |
| Just me          | `FINANCE_USER_MODE=single` | Owner only. The user directory and workspace switcher stay hidden.                                        |
| Several people   | `FINANCE_USER_MODE=multi`  | Invite users from Settings → Users. Each person has separate credentials, profiles, clients and activity. |

The example starts in single mode. Existing installations without the setting retain multi-user mode. Changing to single suspends member access and keeps their data. Recreate the container to apply changes. Reconnect OAuth clients after a restart.

## First connection

1. **[Deploy on Linux](docs/deploy.md#deploy-with-docker).** Configure an HTTPS origin and trusted proxy, generate credentials locally and run the Docker sandbox check. Keep the private files on the host.
2. **Sign in at `/monitor`.** Use the owner recovery key from the generated `secrets/client-access.json`. Save it in a password manager and enroll a passkey in Settings → Security.
3. **Open Integrations.** Choose a bank or card, name the profile and test it once. A test makes a real login attempt.
4. **Open Clients → New client.** Choose Claude, ChatGPT or a custom HTTPS callback. Start with summaries. Save the client ID and one-time secret together.
5. **Connect your assistant.** Use the URL shown in Clients, ending in `/mcp`. Enter the pair in the connector’s OAuth settings and approve access on your Finance server.

Start with **“List my profiles and tell me which ones are credit cards.”** This checks the connection without logging in to a bank.

## What can I ask?

Each access level includes the preceding tools. You can change access or revoke an individual client from the console.

| Access                | Example                                            | MCP tools                                                           |
| --------------------- | -------------------------------------------------- | ------------------------------------------------------------------- |
| Summaries             | Which profiles do I have?                          | `list_bank_profiles`, `get_profile_info`                            |
| Summaries             | Compare this month’s spending with last month.     | `get_financial_overview`, `get_spending_summary`, `compare_periods` |
| Subscription insights | What do I pay for every month?                     | `detect_subscriptions`                                              |
| Full read             | Find charges from a merchant in Hebrew or English. | `search_transactions`, `get_bank_transactions`                      |

Bank settlements can overlap with card purchases. The overview keeps profiles and currencies separate. Subscription matches are estimates. The server cannot move money or cancel a subscription.

## Where the data goes

- Each workspace stores encrypted bank credentials in SQLite. The host administrator can access the database and encryption key.
- Financial results are computed in memory without a transaction cache. Optional diagnostic reports can contain screenshots and expire after 15 minutes.
- Agents receive the requested results. The 15-minute handling instruction cannot force a provider to erase chat history. Shared OAuth registrations and the owner API token have full read access.

See the [security boundaries](SECURITY.md), [deployment guide](docs/deploy.md) and [maintenance instructions](docs/operations.md#maintenance).

## Contribute

Use Node.js 24.14 or newer. The test suite uses fake credentials.

```sh
npm ci
npm run check
npm test
npm run format:check
```

See [Contributing](CONTRIBUTING.md) for browser verification and the [code map](docs/operations.md#code-layout) for the TypeScript modules.

## License

Original code and branding are available under the [MIT License](LICENSE). Dependencies and the [Chromium sandbox profile](deploy/README.md) retain their own licenses. Provider names belong to their respective owners. This independent project has no bank affiliation.
