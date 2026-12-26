// Run from the project root. Never read credential values or print Compose's environment.
import { execFileSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import { isIPv4 } from 'node:net';
import { resolve } from 'node:path';

class SetupError extends Error {}

function docker(...args: string[]) {
  execFileSync('docker', args, { stdio: 'inherit' });
}

function preflight() {
  if (process.platform !== 'linux' || !process.getuid?.())
    throw new SetupError('Run as an ordinary Linux user with Docker access.');
  for (const file of [
    'secrets/finance.env',
    'secrets/credentials.key',
    'private-settings',
  ]) {
    const stat = lstatSync(file);
    const directory = file === 'private-settings';
    if (
      !(directory ? stat.isDirectory() : stat.isFile()) ||
      stat.uid !== process.getuid() ||
      (stat.mode & 0o777) !== (directory ? 0o700 : 0o600)
    )
      throw new SetupError(
        'Check private file ownership and modes in docs/deploy.md.',
      );
  }
  const compose = JSON.parse(
    execFileSync('docker', ['compose', 'config', '--format', 'json'], {
      encoding: 'utf8',
    }),
  );
  const { user, environment } = compose.services.mcp;
  if (user !== process.getuid() + ':' + process.getgid?.())
    throw new SetupError(
      'Set FINANCE_UID and FINANCE_GID to match your account.',
    );
  const url = new URL(environment.PUBLIC_URL);
  if (
    url.protocol !== 'https:' ||
    url.origin !== environment.PUBLIC_URL ||
    /(^|\.)(example|example\.(com|net|org))$/.test(url.hostname)
  )
    throw new SetupError(
      'Set PUBLIC_URL to your HTTPS origin without a trailing slash.',
    );
  if (!['single', 'multi'].includes(environment.FINANCE_USER_MODE))
    throw new SetupError('Choose single or multi mode.');
  const ip = environment.TRUSTED_PROXY_IPS;
  if (!isIPv4(ip) || ip === '192.0.2.1' || ip.startsWith('127.'))
    throw new SetupError('Set TRUSTED_PROXY_IPS to the connector address.');
  const addresses = execFileSync(
    'docker',
    [
      'network',
      'inspect',
      compose.networks.default.name,
      '--format',
      '{{range .Containers}}{{println .IPv4Address}}{{end}}',
    ],
    { encoding: 'utf8' },
  );
  if (!addresses.split('\n').some((address) => address.split('/')[0] === ip))
    throw new SetupError(
      'The configured proxy is absent from the Compose network. Check the tunnel connection.',
    );
  return url.origin;
}

try {
  const origin = preflight();
  docker('compose', 'build', 'mcp');
  docker(
    'compose',
    'run',
    '--rm',
    '--no-deps',
    '-v',
    resolve('scripts/browser-smoke.ts') + ':/app/browser-smoke.ts:ro',
    'mcp',
    'node',
    '/app/browser-smoke.ts',
  );
  docker(
    'compose',
    'up',
    '-d',
    '--no-build',
    '--wait',
    '--wait-timeout',
    '60',
    'mcp',
  );
  console.log(
    'Container healthy. Verify HTTPS and sign in at ' + origin + '/monitor',
  );
} catch (error) {
  console.error(
    error instanceof SetupError
      ? error.message
      : 'Deployment stopped. Check Docker, private mounts and network setup in docs/deploy.md.',
  );
  process.exitCode = 1;
}
