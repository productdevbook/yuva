import type { ReactNode } from "react"

interface Props {
  tabs: { id: string; label: string; panel: ReactNode }[]
  label: string
  sync?: boolean
}

export default function ShadcnTabs({ tabs, label, sync = false }: Props) {
  return (
    <div data-tabs="" data-sync={sync ? "pm" : undefined}>
      <div role="tablist" aria-label={label} className="flex gap-1 border-b border-rule">
        {tabs.map((tab, i) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            data-tab={tab.id}
            aria-selected={i === 0}
            className="relative -mb-px h-9 px-3 text-sm text-ink-soft hover:text-ink aria-selected:font-medium aria-selected:text-ink aria-selected:after:absolute aria-selected:after:inset-x-0 aria-selected:after:bottom-0 aria-selected:after:h-0.5 aria-selected:after:bg-signal"
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab, i) => (
        <div key={tab.id} role="tabpanel" data-panel={tab.id} hidden={i !== 0}>
          {tab.panel}
        </div>
      ))}
    </div>
  )
}
