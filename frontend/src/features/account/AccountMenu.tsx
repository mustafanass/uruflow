import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, KeyRound, LogOut } from 'lucide-react'
import { useWorkspace } from '@/shared/hooks'
import { setTheme, useTheme } from '@/shared/hooks/useTheme'
import { themeIcons } from '@/shared/ui/theme-icons'
import { ChangePassword } from './ChangePassword'

export function AccountMenu({ signOut }: { signOut: () => void }) {
  const { session } = useWorkspace()
  const { theme, next: nextTheme } = useTheme()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const id = useId()
  const openAtEnd = useRef(false)
  const account = session.user!
  const Icon = themeIcons[theme]
  useEffect(() => {
    if (!open) return
    const items =
      menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')
    items?.[openAtEnd.current ? items.length - 1 : 0]?.focus()
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  function close() {
    setOpen(false)
    trigger.current?.focus()
  }
  return (
    <div className="account-menu" ref={root}>
      <button
        className="account-trigger"
        aria-label={'Account menu for ' + account.username}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        ref={trigger}
        onClick={() => {
          openAtEnd.current = false
          setOpen((value) => !value)
        }}
        onKeyDown={(event) => {
          if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
            event.preventDefault()
            openAtEnd.current = event.key === 'ArrowUp'
            setOpen(true)
          }
        }}
      >
        <span className="account-avatar">
          {account.username[0].toUpperCase()}
        </span>
        <span className="account-name">
          <strong>{account.username}</strong>
          <span>{account.role}</span>
        </span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && (
        <div
          className="account-dropdown"
          role="menu"
          id={id}
          ref={menu}
          aria-label="Your account"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              close()
              return
            }
            if (event.key === 'Tab') {
              setOpen(false)
              return
            }
            const items = [
              ...menu.current!.querySelectorAll<HTMLButtonElement>(
                '[role="menuitem"]',
              ),
            ]
            const index = items.indexOf(
              document.activeElement as HTMLButtonElement,
            )
            const next = nextItem(event.key, index, items.length)
            if (next !== undefined) {
              event.preventDefault()
              items[next].focus()
            }
          }}
        >
          <div className="account-summary">
            <strong>{account.username}</strong>
            <small>{account.role}</small>
          </div>
          <button
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              close()
              setPassword(true)
            }}
          >
            <KeyRound size={16} aria-hidden="true" />
            Change password
          </button>
          <button
            role="menuitem"
            tabIndex={-1}
            onClick={() => setTheme(nextTheme)}
          >
            <Icon size={16} aria-hidden="true" />
            Theme: {theme}
            <span>{nextTheme}</span>
          </button>
          <button
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              close()
              signOut()
            }}
          >
            <LogOut size={16} aria-hidden="true" />
            Sign out
          </button>
        </div>
      )}
      {password && <ChangePassword onClose={() => setPassword(false)} />}
    </div>
  )
}

function nextItem(key: string, index: number, total: number) {
  switch (key) {
    case 'ArrowDown':
      return (index + 1) % total
    case 'ArrowUp':
      return (index - 1 + total) % total
    case 'Home':
      return 0
    case 'End':
      return total - 1
  }
}
