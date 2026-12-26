# Working on Finance MCP

Apply the [Ponytail workflow](https://github.com/DietrichGebert/ponytail/blob/main/skills/ponytail/SKILL.md): read the affected flow, reuse existing libraries, make the smallest complete change, and test security-sensitive behavior. Prefer readable TypeScript over extra layers.

Never read or print `secrets/` or `private-settings/` contents into an agent transcript. Use fake credentials in tests. Do not run a live bank scrape without the owner's request. Preserve OAuth validation, private credential mounts, secret-free error responses, and Chromium's sandbox. Do not disable these to make a test pass.

Run `npm run check`, `npm test`, and `npm run format:check` for relevant code changes. Check `npm audit --omit=dev` when dependencies change. Docker/browser changes also need the browser smoke command in README. Do not claim a live bank or cloud-client connection was verified by mocks.

Vault/OpenBao, scheduled scraping, payment tools and persistent financial storage are outside the current scope.
