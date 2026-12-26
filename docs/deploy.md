# Deploy Finance MCP

Use one Linux Docker host, one persistent settings directory and one Cloudflare Tunnel connector. You control the host and its backups. Cloudflare terminates public HTTPS, so account for that trust boundary before routing financial data through it.

| Where                           | Deployment path                                                      |
| ------------------------------- | -------------------------------------------------------------------- |
| Linux home server or VPS        | [Deploy with Docker](#deploy-with-docker)                            |
| Portainer                       | [Manage the Docker deployment](#portainer)                           |
| Cloudflare                      | [Connect a Tunnel](#3-connect-cloudflare-tunnel) to the Docker host  |
| Fly.io or Cloudflare Containers | [Review hosting requirements](#other-hosts) before attempting a port |

## Deploy with Docker

Start with Git, Node.js 24.14+, Docker Engine and the Docker Compose v2 plugin. Use an ordinary Linux account with Docker access. Only trusted administrators should have access to Docker. Use encrypted host storage. Reserve enough RAM for the container’s 1.5 GiB limit plus the OS and connector.

### 1. Choose your address and mode

On a **new installation** run the following. Preserve existing configuration on upgrades.

```sh
git clone https://github.com/yotavm/finance-mcp.git
cd finance-mcp
npm ci
cp -n .env.example .env
id -u
id -g
```

Edit the nonsecret `.env` file. Replace the sample hostname with a dedicated hostname on your Cloudflare zone. Match the numeric IDs to the two commands above. The temporary proxy address is reserved for documentation and will be replaced before launch.

```dotenv
PUBLIC_URL=https://finance.example.com
FINANCE_USER_MODE=single
FINANCE_UID=1000
FINANCE_GID=1000
TRUSTED_PROXY_IPS=192.0.2.1
```

Choose `single` for yourself or `multi` for private workspaces managed from Settings → Users. Keep the hostname stable for passkeys and OAuth.

### 2. Generate credentials once

```sh
umask 077
node --env-file=.env --import tsx scripts/setup.ts
install -d -m 700 private-settings
docker compose config --quiet
docker compose build mcp
docker compose create --no-build mcp
```

The last command creates the Docker network and a stopped container. **Do not start it yet.** Open `secrets/client-access.json` locally with a private editor and save your owner recovery key in a password manager. Keep this file off shared drives and out of the image. Never paste its contents into chat, a ticket or Portainer.

The server mounts `secrets/finance.env` and `secrets/credentials.key` read-only. Keep them mode 0600 and their parent directory mode 0700. Protect the encryption key separately from encrypted database backups. Losing it makes stored bank credentials unrecoverable.

### 3. Connect Cloudflare Tunnel

Use the [Cloudflare Tunnel setup guide](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/) to run a dedicated Docker connector on this host. Store its token privately in that connector. The tunnel establishes outbound connections. Keep port 3847 on loopback and leave inbound firewall ports closed.

Set the connector name to your own container name. These commands assume the default Compose project name `finance`.

```sh
connector=cloudflared
docker network connect finance_default "$connector"
docker inspect --format '{{(index .NetworkSettings.Networks "finance_default").IPAddress}}' "$connector"
```

Replace `TRUSTED_PROXY_IPS` in `.env` with that exact IPv4 address. Verify the connector identity yourself. The launch helper checks network membership only. Never trust the entire subnet. Recheck after replacing the connector. To manage the network attachment declaratively, reference `finance_default` as an external network in the connector’s own Compose stack.

### 4. Launch

```sh
node deploy/docker.ts
```

This local workflow checks the private file modes, owner IDs, public origin and proxy address. It builds the image, runs a sandboxed Chromium test with fake data and starts the service only after the test passes. It waits for container health. A successful smoke test does not verify a live bank.

In the Cloudflare dashboard, publish the **whole hostname** to `http://mcp:3847` with the public hostname as the HTTP Host header. Preserve HTTPS forwarding and the client IP header. Redirect public HTTP to HTTPS. Bypass caching and avoid recording authorization headers, cookies or request bodies. Browser-only challenges can block OAuth clients. For CLI management use `cf auth whoami` and `cf cli search "tunnel configuration"`. Preserve existing ingress rules when editing a shared tunnel.

### 5. Verify before adding banks

```sh
origin=https://finance.example.com
curl -fsS "$origin/healthz"
curl -sS -o /dev/null -w '%{http_code}\n' "$origin/mcp"
curl -fsS "$origin/.well-known/oauth-protected-resource/mcp"
```

Expect a healthy status, **401** for the anonymous MCP request and discovery metadata matching your hostname. If any check fails, fix routing before entering credentials. A 403 often means a proxy address mismatch. For a 502, check container health and the connector’s Docker network. If Chromium fails, inspect [sandbox requirements](../deploy/README.md). Keep the sandbox and seccomp policy enabled.

Open `/monitor` on the same HTTPS hostname. Sign in as `owner`, register a passkey, then open Integrations. Add a bank, create a client in Clients and start with summaries only. Ask your agent to list profiles first. That check requires no bank login.

## Portainer

Connect Portainer to the same Docker environment. Use **Containers** to inspect the Compose-managed service, its health and resource usage. Keep deployment and updates on the host using the command above. Do not launch a duplicate stack, paste credentials into stack variables or mount the Docker socket into Finance. The host paths and custom seccomp profile must resolve on the deployment machine.

## Updates and recovery

Stop the service during consistent backups of `private-settings/` and the audit volume. Keep encrypted copies of the original secret files separately. Restore matching keys and data with the original ownership and modes. Never rerun setup to replace a missing encryption key. After updating the checkout run `npm ci` and `node deploy/docker.ts`. Recreate the container after replacing bind-mounted files with `docker compose up -d --force-recreate --wait mcp`. Restarts invalidate in-memory OAuth sessions. Reconnect clients after upgrading. Avoid `docker compose down -v`, which removes the audit volume.

## Other hosts

**Fly.io** would need a dedicated single Machine with a [persistent volume](https://docs.fly.io/volumes/overview), private file provisioning, an authenticated proxy compatible with this server’s forwarding checks and a passing Chromium sandbox test. Machine root filesystems are ephemeral. This repository has no verified Fly deployment.

**Cloudflare Containers** would need an independently tested [container architecture](https://developers.cloudflare.com/containers/platform-details/architecture/) for durable SQLite state, private mounts, sandboxed Chromium and trusted ingress. The supported Cloudflare path here uses Tunnel with a Linux host. No hosted one-click service receives your credentials.
