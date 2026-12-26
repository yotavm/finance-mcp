# Chromium sandbox profile

`chromium-seccomp.json` is the Playwright Docker seccomp profile from
[`b4d016aadc5cbd2b898a284307975fe73e05483d`](https://github.com/microsoft/playwright/blob/b4d016aadc5cbd2b898a284307975fe73e05483d/utils/docker/seccomp_profile.json).
Its Apache 2.0 license is in `seccomp-LICENSE`.

One additional allow rule enables `chroot`, needed by Chromium **inside its user namespace** when the outer container has all capabilities dropped. The profile retains a deny-by-default syscall policy. User namespaces, PID namespaces and Chromium's seccomp sandbox remain enabled. No `SYS_ADMIN`, `privileged`, `--no-sandbox`, or global host security changes are needed.

The smoke test must pass on each deployment host. Do not disable Chromium's sandbox to work around a failed test.

For network setup and deployment, see the [Docker deployment guide](../docs/deploy.md).
