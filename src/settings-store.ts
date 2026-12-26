import { settingsSchema, type Config } from './config.js';

export function saveSettings(config: Config, input: unknown) {
  const settings = settingsSchema.parse(input);
  if (!config.settingsPath || !config.storage)
    throw new Error('Tenant settings storage is not configured.');
  config.storage.writeSettings(settings);
  // Publish only after the validated transaction commits.
  config.profiles = settings.profiles;
  config.disabledClientIds = settings.disabledClientIds;
  config.apiEnabled = settings.apiEnabled;
}
