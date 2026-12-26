# Contributing

Start with the [local checks](README.md#contribute). Use synthetic fixtures, keep TypeScript modules small and test both allowed and denied requests. Include a regression test for any change to permissions, workspace isolation or financial calculations.

For Docker or browser changes, run the [offline Chromium check](docs/operations.md#docker-and-portainer) on Linux. Keep the sandbox enabled. Never run unattended bank logins in CI.

Before submitting, inspect the diff for private data. Describe the behavior change, checks run and any remaining limitations. Use fake data in screenshots. Follow the [security guide](SECURITY.md) for sensitive reports.
