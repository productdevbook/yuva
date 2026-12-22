import { useLingui } from "@lingui/react/macro"

import { cn } from "@/lib/utils"

type Mode = "message" | "note"

export function ModeSwitch({
  mode,
  preview,
  onMode,
  onPreview,
}: {
  mode: Mode
  preview: boolean
  onMode: (mode: Mode) => void
  onPreview: () => void
}) {
  const { t } = useLingui()
  const tabs: [string, string, boolean, () => void][] = [
    ["message", t`Reply`, !preview && mode === "message", () => onMode("message")],
    ["note", t`Note`, !preview && mode === "note", () => onMode("note")],
    ["preview", t`Preview`, preview, onPreview],
  ]
  return (
    <div
      role="tablist"
      aria-label={t`Message type`}
      className="inline-flex shrink-0 gap-0.5 rounded-lg border bg-neutral-tint p-0.5"
    >
      {tabs.map(([key, label, on, pick]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={on}
          onClick={pick}
          className={cn(
            "h-[30px] rounded-md px-3 text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:h-10",
            on ? "bg-surface text-ink shadow-[0_0_0_1px_var(--line)]" : "text-ink-quiet hover:text-ink"
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
