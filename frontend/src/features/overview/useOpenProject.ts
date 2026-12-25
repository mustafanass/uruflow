import { useSearchParams } from 'react-router-dom'

const parameter = 'open'

export function useOpenProject() {
  const [params, setParams] = useSearchParams()
  const openKey = params.get(parameter)

  function toggle(key: string) {
    const next = new URLSearchParams(params)
    if (openKey === key) {
      next.delete(parameter)
    } else {
      next.set(parameter, key)
    }
    setParams(next, { replace: true })
  }

  return { openKey, toggle }
}
