type SystemAccess = 'everyone' | 'fleet' | 'admin'
export type SystemPath = 'server' | 'images' | 'users' | 'audit'

interface SystemSection {
  path: SystemPath
  label: string
  access: SystemAccess
}

export const systemSections: SystemSection[] = [
  { path: 'server', label: 'Server', access: 'everyone' },
  { path: 'images', label: 'Images', access: 'fleet' },
  { path: 'users', label: 'Users', access: 'admin' },
  { path: 'audit', label: 'Audit log', access: 'admin' },
]
const earlierTabs = new Map<string, SystemPath>([
  ['Access', 'users'],
  ['Audit log', 'audit'],
])

export function visibleSections(canAdmin: boolean, fleetAccess: boolean) {
  return systemSections.filter(({ access }) => {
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

export function sectionForTab(tab: string | null): SystemPath {
  return earlierTabs.get(tab || '') || 'server'
}
