# Security

Report suspected vulnerabilities privately to the repository maintainer using GitHub private vulnerability reporting if enabled. Do not post credentials, account numbers, statements, live callback URLs, debug reports or screenshots in public issues. Reproduce with fake data.

## Before connecting a bank

- Run only on a host you administer and trust. People with root or Docker access can read mounted keys. Back up the database and master key separately.
- Use a dedicated HTTPS hostname. Trust only the forwarding proxy’s verified address. Keep the Chromium sandbox enabled.
- Create a named OAuth client per connection. Grant only the access needed. Even a one-day summary may reveal a single transaction.
- Never paste bank credentials, OAuth secrets, access tokens or recovery keys into an assistant. The assistant and its provider can retain returned results.
- Treat optional debug images as private. Downloaded copies remain after server expiry.

## If a credential leaks

Revoke the affected workspace client under Clients. Rotate any exposed shared credential separately. Restarting revokes current OAuth grants, while direct bearer tokens remain valid until disabled or rotated. See [maintenance](docs/operations.md#maintenance). For bank credentials, use the provider’s own recovery process.
