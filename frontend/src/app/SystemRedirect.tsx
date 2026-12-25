import { Navigate, useSearchParams } from 'react-router-dom'

import { sectionForSystemTab } from '@/features/settings/settings-sections'

export function SystemRedirect() {
  const [params] = useSearchParams()
  const section = sectionForSystemTab(params.get('tab'))
  return <Navigate replace to={'/settings/' + section} />
}
