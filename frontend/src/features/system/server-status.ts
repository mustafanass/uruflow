interface ServerStatus {
  title: string
  tone: 'warn' | 'bad'
  detail: string
}

export function serverStatus(
  registry: string,
  live: boolean,
): ServerStatus | null {
  if (!live) {
    return {
      title: 'Not receiving updates',
      tone: 'warn',
      detail: 'This page shows the last known state until it reconnects.',
    }
  }
  if (registry === 'unavailable') {
    return {
      title: 'Image registry unavailable',
      tone: 'bad',
      detail: 'Agents cannot push or pull images until it is back.',
    }
  }
  if (registry === 'maintenance') {
    return {
      title: 'Image registry in maintenance',
      tone: 'warn',
      detail: 'Releases cannot start until it finishes.',
    }
  }
  return null
}
