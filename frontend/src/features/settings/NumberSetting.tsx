import type { LucideIcon } from 'lucide-react'

import { SettingRow } from '@/shared/ui'

export function NumberSetting({
  icon,
  title,
  detail,
  name,
  unit,
  value,
  min,
  max,
  onChange,
}: {
  icon: LucideIcon
  title: string
  detail: string
  name: string
  unit: string
  value: string
  min: number
  max: number
  onChange: (value: string) => void
}) {
  return (
    <SettingRow icon={icon} title={title} detail={detail} id={name}>
      <span className="number-setting">
        <input
          id={name}
          name={name}
          type="number"
          min={min}
          max={max}
          required
          value={value}
          aria-describedby={name + '-detail'}
          onChange={(event) => onChange(event.target.value)}
        />
        {unit}
      </span>
    </SettingRow>
  )
}
