import { useState } from 'react'

import { KeyRound, Layers, Package } from 'lucide-react'

import { serverStatus } from '@/features/system/server-status'
import { api } from '@/shared/api'
import { useLoad, useWorkspace } from '@/shared/hooks'
import type { RegistrySettings as Settings } from '@/shared/types'
import { Badge, ErrorState, SettingRow, Spinner } from '@/shared/ui'
import { RelativeTime } from '@/shared/ui/RelativeTime'

import { NumberSetting } from './NumberSetting'
import { SettingsForm } from './SettingsForm'

const url = '/api/settings/registry'

export function RegistrySettings() {
  const { data, error, reload, setData } = useLoad<Settings>(url)
  if (error) return <ErrorState message={error} retry={reload} />
  if (!data) return <Spinner />
  return <RegistryForm key={data.revision} settings={data} saved={setData} />
}

function RegistryForm({
  settings,
  saved,
}: {
  settings: Settings
  saved: (settings: Settings) => void
}) {
  const { confirm, snapshot } = useWorkspace()
  const retain = String(settings.retain_releases)
  const [nextRetain, setNextRetain] = useState(retain)
  function rotate() {
    confirm({
      title: 'Rotate registry password',
      description:
        'A new password is generated, the registry restarts for a few seconds and every connected agent receives the new login. Offline agents receive it when they reconnect. Releases cannot start until it finishes.',
      label: 'Rotate password',
      success: 'Registry password rotated',
      run: async () =>
        saved(
          await api<Settings>(url + '/password', {
            method: 'POST',
            body: { revision: settings.revision },
          }),
        ),
    })
  }
  return (
    <SettingsForm
      changed={nextRetain !== retain}
      success="Image cleanup updated"
      save={async () =>
        saved(
          await api<Settings>(url, {
            method: 'PUT',
            body: {
              revision: settings.revision,
              retain_releases: Number(nextRetain),
            },
          }),
        )
      }
      reset={() => setNextRetain(retain)}
    >
      <SettingRow
        icon={Package}
        title="Status"
        detail={serverStatus(snapshot?.registry || '', true)?.detail}
      >
        <Badge value={snapshot?.registry} />
      </SettingRow>
      <SettingRow
        icon={KeyRound}
        title="Password"
        detail={
          <>
            Changed <RelativeTime value={settings.password_at} />. Agents get a
            new one by themselves.
          </>
        }
      >
        <button type="button" className="button small" onClick={rotate}>
          Rotate
        </button>
      </SettingRow>
      <NumberSetting
        icon={Layers}
        title="Keep for each service"
        detail="Older images are removed, never the ones in use. 0 keeps all."
        name="retain_releases"
        unit="images"
        min={0}
        max={1000}
        value={nextRetain}
        onChange={setNextRetain}
      />
    </SettingsForm>
  )
}
