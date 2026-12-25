import { setTheme, useTheme } from '@/shared/hooks/useTheme'

import { themeIcons } from './theme-icons'

export function ThemeToggle() {
  const { theme, next } = useTheme()
  const Icon = themeIcons[theme]
  const title = 'Theme: ' + theme + '. Switch to ' + next
  return (
    <button
      type="button"
      className="icon-button"
      title={title}
      aria-label={title}
      onClick={() => setTheme(next)}
    >
      <Icon size={18} aria-hidden="true" />
    </button>
  )
}
