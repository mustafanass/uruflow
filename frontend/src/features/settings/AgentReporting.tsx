import { useState } from 'react'

import { Gauge, Unplug } from 'lucide-react'

import { api } from '@/shared/api'
import { useLoad } from '@/shared/hooks'
import type { AgentReporting as Settings } from '@/shared/types'
import { ErrorState, Spinner } from '@/shared/ui'

import { NumberSetting } from './NumberSetting'
import { ReportingNow } from './ReportingNow'
import { SettingsForm } from './SettingsForm'

const url = '/api/settings/agents'

export function AgentReporting() {
  const { data, error, reload, setData } = useLoad<Settings>(url)
  if (error) return <ErrorState message={error} retry={reload} />
  if (!data) return <Spinner />
  return (
    <>
      <ReportingForm key={data.revision} settings={data} saved={setData} />
      <ReportingNow settings={data} />
    </>
  )
}

function ReportingForm({
  settings,
  saved,
}: {
  settings: Settings
  saved: (settings: Settings) => void
}) {
  const metrics = String(settings.metrics_sec)
  const reconnect = String(settings.reconnect_sec)
  const [nextMetrics, setNextMetrics] = useState(metrics)
  const [nextReconnect, setNextReconnect] = useState(reconnect)
  return (
    <SettingsForm
      changed={nextMetrics !== metrics || nextReconnect !== reconnect}
      pending={
        settings.managed
          ? ''
          : 'Each agent uses its own file until you save here.'
      }
      label={settings.managed ? 'Save' : 'Use for all agents'}
      success="Agent reporting updated"
      save={async () =>
        saved(
          await api<Settings>(url, {
            method: 'PUT',
            body: {
              revision: settings.revision,
              metrics_sec: Number(nextMetrics),
              reconnect_sec: Number(nextReconnect),
            },
          }),
        )
      }
      reset={() => {
        setNextMetrics(metrics)
        setNextReconnect(reconnect)
      }}
    >
      <NumberSetting
        icon={Gauge}
        title="Report every"
        detail="How often agents send their usage and container state."
        name="metrics_sec"
        unit="seconds"
        min={2}
        max={300}
        value={nextMetrics}
        onChange={setNextMetrics}
      />
      <NumberSetting
        icon={Unplug}
        title="Reconnect after"
        detail="How long an agent waits before it tries the server again."
        name="reconnect_sec"
        unit="seconds"
        min={1}
        max={60}
        value={nextReconnect}
        onChange={setNextReconnect}
      />
    </SettingsForm>
  )
}
