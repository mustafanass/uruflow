const pressureShare = 90

export function isPressure(share: number) {
  return share > pressureShare
}

export function statusTone(state: string) {
  if (
    [
      'healthy',
      'online',
      'running',
      'succeeded',
      'completed',
      'built',
      'success',
      'resolved',
      'enabled',
      'started',
    ].includes(state)
  )
    return 'good'
  if (
    [
      'unhealthy',
      'failed',
      'degraded',
      'critical',
      'dead',
      'exited',
      'error',
      'offline',
      'unavailable',
    ].includes(state)
  )
    return 'bad'
  if (
    ['missing', 'warning', 'restarting', 'maintenance', 'queued'].includes(
      state,
    )
  )
    return 'warn'
  if (
    [
      'building',
      'releasing',
      'deploying',
      'pending',
      'starting',
      'requested',
    ].includes(state)
  )
    return 'warn'
  return 'neutral'
}
