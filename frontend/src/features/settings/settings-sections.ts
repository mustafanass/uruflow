type SettingsAccess = 'everyone' | 'fleet' | 'admin'
export type SettingsPath =
  'server' | 'registry' | 'webhooks' | 'agents' | 'access' | 'audit'

interface SettingsSection {
  path: SettingsPath
  label: string
  access: SettingsAccess
}

export const settingsSections: SettingsSection[] = [
  { path: 'server', label: 'Server', access: 'everyone' },
  { path: 'registry', label: 'Registry', access: 'fleet' },
  { path: 'webhooks', label: 'Webhooks', access: 'admin' },
  { path: 'agents', label: 'Agents', access: 'admin' },
  { path: 'access', label: 'Access', access: 'admin' },
  { path: 'audit', label: 'Audit log', access: 'admin' },
]
const systemTabs = new Map<string, SettingsPath>([
  ['Access', 'access'],
  ['Audit log', 'audit'],
])

export function visibleSections(canAdmin: boolean, fleetAccess: boolean) {
  return settingsSections.filter(({ access }) => {
    switch (access) {
      case 'everyone':
        return true
      case 'fleet':
        return fleetAccess
      case 'admin':
        return canAdmin
    }
  })
}

export function sectionForSystemTab(tab: string | null): SettingsPath {
  return systemTabs.get(tab || '') || 'server'
}
