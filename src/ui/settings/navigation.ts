export const settingsTabs = {
  users: {
    label: 'Users',
    title: 'Server users',
    description: 'Create and disable private user workspaces.',
  },
  overview: {
    label: 'Overview',
    title: 'Project settings',
    description:
      'Set up your private connection between your banks and your agents.',
  },
  security: {
    label: 'Security',
    title: 'Security',
    description: 'Manage passkeys, verification and your recovery key.',
  },
  access: {
    label: 'App access',
    title: 'App access',
    description: 'Control which apps can read your configured bank profiles.',
  },
} as const;
export type SettingsTab = keyof typeof settingsTabs;
