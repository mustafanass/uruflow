import { useCallback, useEffect, useRef, useState } from 'react'

import { subscribeLive } from '@/shared/api/live-stream'
import { type Sample, type Snapshot } from '@/shared/types'
import { available } from '@/shared/utils'
import { WorkspaceState } from '@/shared/workspace/context'

const emptySamples: Sample[] = []

export function useLiveSnapshot(expire: () => void, username: string) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [stale, setStale] = useState(false)
  const [connection, setConnection] =
    useState<WorkspaceState['connection']>('connecting')
  const history = useRef(new Map<string, Sample[]>())
  const current = useRef<Snapshot | null>(null)
  useEffect(() => {
    let timer = 0
    let outdated = false
    setStale(false)
    const received = () => {
      if (outdated) {
        outdated = false
        setStale(false)
      }
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        outdated = true
        setStale(true)
      }, 6500)
    }
    const unsubscribe = subscribeLive(username, (event, data) => {
      if (event === 'session-expired') {
        expire()
        return
      }
      if (event === 'connection') {
        setConnection(data as WorkspaceState['connection'])
        return
      }
      if (event === 'heartbeat') {
        received()
        setConnection('live')
        return
      }
      if (event !== 'snapshot' && event !== 'snapshot-update') return
      try {
        const value = (
          event === 'snapshot-update'
            ? { ...current.current, ...(data as object) }
            : data
        ) as Snapshot
        current.current = value
        value.agents ??= []
        value.projects ??= []
        value.containers ??= []
        value.releases ??= []
        value.alerts ??= []
        value.activity ??= []
        value.problems ??= []
        value.empty_placements ??= {}
        value.project_states ??= {}
        value.config_states ??= {}
        value.checks ??= []
        const record = (key: string, sample: Sample) => {
          if (!Number.isFinite(sample.at) || sample.at <= 0) {
            return
          }
          const values = history.current.get(key) || []
          if (values.length && sample.at <= values[values.length - 1].at) {
            return
          }
          history.current.set(key, [...values.slice(-119), sample])
        }
        for (const agent of value.agents) {
          const metrics = agent.metrics
          if (metrics) {
            record('agent/' + agent.id, {
              at: Date.parse(metrics.collected_at),
              cpu: available(metrics, 'cpu') ? metrics.cpu_percent : null,
              memory: available(metrics, 'memory') ? metrics.memory_used : null,
            })
          }
        }
        if (value.host) {
          record('server', {
            at: Date.parse(value.host.collected_at),
            cpu: available(value.host, 'cpu') ? value.host.cpu_percent : null,
            memory: available(value.host, 'memory')
              ? value.host.memory_used
              : null,
          })
        }
        const currentContainers = new Set(
          value.containers.map(
            (container) =>
              'container/' + container.agent_id + '/' + container.id,
          ),
        )
        for (const key of history.current.keys())
          if (key.startsWith('container/') && !currentContainers.has(key)) {
            history.current.delete(key)
          }
        for (const container of value.containers)
          if (container.stats_available) {
            record('container/' + container.agent_id + '/' + container.id, {
              at: Date.parse(container.observed_at),
              cpu: container.cpu_percent,
              memory: container.memory_usage,
              rx: container.network_rx,
              tx: container.network_tx,
            })
          }
        setSnapshot(value)
        received()
      } catch {
        setConnection('reconnecting')
      }
    })
    return () => {
      clearTimeout(timer)
      unsubscribe()
    }
  }, [expire, username])
  const samples = useCallback(
    (key: string) => history.current.get(key) || emptySamples,
    [],
  )
  return {
    snapshot,
    stale,
    connection,
    samples,
  }
}
