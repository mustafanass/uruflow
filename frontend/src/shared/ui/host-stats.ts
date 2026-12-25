import { Cpu, HardDrive, MemoryStick } from 'lucide-react'

import type { Metrics } from '@/shared/types'
import { available, bytes } from '@/shared/utils'

import type { Stat } from './StatStrip'

export function hostStats(metrics: Metrics | undefined) {
  const stats: Stat[] = []
  if (!metrics) {
    return stats
  }
  if (available(metrics, 'cpu')) {
    stats.push({
      label: 'CPU',
      icon: Cpu,
      value: metrics.cpu_percent.toFixed(1) + '%',
      share: metrics.cpu_percent,
    })
  }
  if (available(metrics, 'memory')) {
    stats.push({
      label: 'Memory',
      icon: MemoryStick,
      value: bytes(metrics.memory_used),
      detail: 'of ' + bytes(metrics.memory_total),
      share: metrics.memory_percent,
    })
  }
  if (available(metrics, 'disk')) {
    stats.push({
      label: 'Disk',
      icon: HardDrive,
      value: bytes(metrics.disk_used),
      detail: 'of ' + bytes(metrics.disk_total),
      share: metrics.disk_percent,
    })
  }
  return stats
}
