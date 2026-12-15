import { useLingui } from "@lingui/react/macro"
import { BoldIcon, ItalicIcon, LinkIcon, ListIcon, QuoteIcon, type LucideIcon } from "lucide-react"

import { IconButton } from "@/components/IconButton"
import type { Format } from "@/features/public/writing/markdown"
import { alt, mod } from "@/lib/shortcuts"
import { cn } from "@/lib/utils"

export function formatKey(e: React.KeyboardEvent): Format | undefined {
  const modified = e.metaKey || e.ctrlKey
  if (modified && !e.altKey && !e.shiftKey) return ({ KeyB: "bold", KeyI: "italic" } as const)[e.code]
  if (modified && !e.altKey) return ({ Digit8: "bullets", Digit9: "quote" } as const)[e.code]
  return e.altKey && !modified && !e.shiftKey && e.code === "KeyK" ? "link" : undefined
}

export function FormatRow({ onFormat, className }: { onFormat: (kind: Format) => void; className?: string }) {
  const { t } = useLingui()
  const tools: [Format, LucideIcon, string][] = [
    ["bold", BoldIcon, `${t`Bold`} (${mod} B)`],
    ["italic", ItalicIcon, `${t`Italic`} (${mod} I)`],
    ["link", LinkIcon, `${t`Link`} (${alt} K)`],
    ["bullets", ListIcon, `${t`Bulleted list`} (${mod} ⇧ 8)`],
    ["quote", QuoteIcon, `${t`Quote`} (${mod} ⇧ 9)`],
  ]
  return (
    <div role="toolbar" aria-label={t`Formatting`} className={cn("flex w-full gap-0.5 overflow-x-auto", className)}>
      {tools.map(([kind, Icon, label]) => (
        <IconButton key={kind} label={label} onMouseDown={(e) => e.preventDefault()} onClick={() => onFormat(kind)}>
          <Icon />
        </IconButton>
      ))}
    </div>
  )
}
