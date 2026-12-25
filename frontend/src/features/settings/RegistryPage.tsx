import { RegistryCatalog } from '@/features/registry/RegistryCatalog'
import { useWorkspace } from '@/shared/hooks'

import { RegistrySettings } from './RegistrySettings'

export function RegistryPage() {
  const { canAdmin } = useWorkspace()
  return (
    <>
      {canAdmin && <RegistrySettings />}
      <RegistryCatalog />
    </>
  )
}
