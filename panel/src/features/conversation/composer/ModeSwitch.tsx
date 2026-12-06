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
    <div role="tablist" aria-label={t`Message type`} className="-mb-px flex items-end gap-1">
      {tabs.map(([key, label, on, pick]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={on}
          onClick={pick}
          className={cn(
            "h-9 rounded-t-md border border-transparent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
            on
              ? "border-border border-b-background bg-background font-medium"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
