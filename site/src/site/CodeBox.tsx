import type { CSSProperties } from "react"
import { copy } from "#app/site/art"
import Svg from "#app/site/Svg"

export type Snippet = { id: string; file: string; code: string }

interface Props {
  name: string
  items: Snippet[]
  value: string
  copyLabel: string
  copiedLabel: string
  style?: CSSProperties
}

export default function CodeBox({ name, items, value, copyLabel, copiedLabel, style }: Props) {
  return (
    <div className="code" style={style}>
      <div className="ct">
        {items.map((s) => (
          <span key={s.id} data-for={name} data-when={s.id} hidden={s.id !== value}>
            {s.file}
          </span>
        ))}
        <button type="button" data-copy={copyLabel} data-copied={copiedLabel}>
          <Svg html={copy} />
          <span data-label="">{copyLabel}</span>
        </button>
      </div>
      {items.map((s) => (
        <pre key={s.id} className="mono" dir="ltr" data-for={name} data-when={s.id} hidden={s.id !== value}>
          {s.code}
        </pre>
      ))}
    </div>
  )
}
