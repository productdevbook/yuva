import type { CSSProperties } from "react"
interface Props {
  name: string
  label: string
  items: [string, string][]
  value: string
  className?: string
  style?: CSSProperties
}

export default function Tabs({ name, label, items, value, className = "tabs", style }: Props) {
  return (
    <div className={className} role="tablist" aria-label={label} data-pick={name} style={style}>
      {items.map(([id, text]) => (
        <button
          key={id}
          type="button"
          className="tab"
          role="tab"
          aria-selected={id === value}
          tabIndex={id === value ? 0 : -1}
          data-value={id}
        >
          {text}
        </button>
      ))}
    </div>
  )
}
