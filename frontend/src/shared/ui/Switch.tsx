export function Switch({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: () => void
}) {
  return (
    <button
      type="button"
      role="switch"
      className="switch"
      aria-label={label}
      aria-checked={checked}
      onClick={onChange}
    >
      {checked ? 'On' : 'Off'}
      <i aria-hidden="true" />
    </button>
  )
}
