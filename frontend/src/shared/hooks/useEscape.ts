import { useEffect, useRef } from 'react'

export function useEscape(active: boolean, close: () => void) {
  const latest = useRef(close)
  latest.current = close

  useEffect(() => {
    if (!active) {
      return
    }
    function closeOnEscape(event: KeyboardEvent) {
      const dialog = document.querySelector('[aria-modal="true"]')
      if (event.key === 'Escape' && !event.defaultPrevented && !dialog) {
        latest.current()
      }
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [active])
}
