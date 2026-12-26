import type { Config, Profile } from '../../config.js';

export type SettingsConfig = Pick<
  Config,
  'publicUrl' | 'apiEnabled' | 'disabledClientIds'
> & {
  workspaceClients?: {
    id: string;
    name: string;
    app: string;
    redirects: string[];
    access: import('../../workspace-clients.js').ClientAccess;
    enabled: boolean;
    connections: number;
  }[];
  apiAvailable?: boolean;
  accountName?: string;
  profiles: Pick<Profile, 'id' | 'company' | 'displayName'>[];
  clients: Pick<
    Config['clients'][number],
    'client_id' | 'client_name' | 'redirect_uris'
  >[];
};
export type SettingsData = {
  users?: import('../../users.js').UserSummary[];
  config: SettingsConfig;
  csrf: string;
  passkeyConfirmed?: boolean;
  connections: Record<string, number>;
  passkeys: { id: string; label: string }[];
};
