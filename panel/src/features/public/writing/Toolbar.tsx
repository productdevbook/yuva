import { useLingui } from "@lingui/react/macro"
import { BoldIcon, Code2Icon, Heading2Icon, ImageIcon, LinkIcon, type LucideIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import type { Format } from "@/features/public/writing/markdown"
import { alt, mod } from "@/lib/shortcuts"

export function Toolbar({
  onFormat,
  onImage,
  uploading,
}: {
  onFormat: (f: Format) => void
  onImage: () => void
  uploading: boolean
}) {
  const { t } = useLingui()
  const tools: [Format | "image", LucideIcon, string][] = [
    ["bold", BoldIcon, `${t`Bold`} (${mod} B)`],
    ["heading", Heading2Icon, t`Heading`],
    ["link", LinkIcon, `${t`Link`} (${alt} K)`],
    ["image", ImageIcon, `${t`Image`} (${alt} I)`],
    ["code", Code2Icon, t`Code`],
  ]
  return (
    <div role="toolbar" aria-label={t`Formatting`} className="y-tbar">
      {tools.map(([id, Icon, label]) => (
        <Button
          key={id}
          variant="ghost"
          size="sm"
          aria-label={label}
          title={label}
          disabled={id === "image" && uploading}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => (id === "image" ? onImage() : onFormat(id))}
        >
          {id === "image" && uploading ? <Spinner /> : <Icon aria-hidden className="y-i" size={16} />}
        </Button>
      ))}
      <span className="y-grow" />
      <span className="y-s12 y-q self-center pe-2">{t`Markdown`}</span>
    </div>
  )
}
