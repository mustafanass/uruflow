import { useNavigate } from 'react-router-dom'

import { RotateCcw } from 'lucide-react'

import { api, segment } from '@/shared/api'
import { useWorkspace } from '@/shared/hooks'
import type { Release } from '@/shared/types'
import { short } from '@/shared/utils'

export function RestoreRelease({ release }: { release: Release }) {
  const { confirm } = useWorkspace()
  const navigate = useNavigate()

  async function restore() {
    const restored = await api<Release>(
      '/api/projects/' + segment(release.project) + '/rollback',
      { method: 'POST', body: { release_id: release.id } },
    )
    navigate('/releases/' + segment(restored.id) + '?tab=Logs')
  }

  function request() {
    confirm({
      title: 'Restore release ' + short(release.id),
      description: `Restore ${release.project} using this release’s saved configuration and exact images. No build is performed.`,
      label: 'Restore release',
      success: 'Release restoration started',
      run: restore,
    })
  }

  return (
    <button className="button" onClick={request}>
      <RotateCcw size={15} aria-hidden="true" />
      Restore release
    </button>
  )
}
