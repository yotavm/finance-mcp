import { loadConfig } from './config.js';
import { createApp } from './app.js';

try {
  const config = loadConfig();
  const { app, audit, closeWorkspaces } = createApp(config);
  const server = app.listen(config.port, config.host, () => {
    console.log(
      `Finance MCP listening on ${config.host}:${config.port}; ${config.profiles.length} bank profiles configured.`,
    );
  });
  server.requestTimeout = 110_000;
  server.headersTimeout = 10_000;
  server.maxConnections = 64;
  const shutdown = () => {
    server.closeAllConnections();
    server.close(() => {
      audit.close();
      closeWorkspaces();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5_000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
} catch {
  // Validation errors can embed secret input. Never print the exception.
  console.error(
    'Startup failed. Check the private env file, permissions, and configuration against README.md.',
  );
  process.exitCode = 1;
}
