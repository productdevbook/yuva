import { useLingui } from "@lingui/react/macro"
import {
  BoldIcon,
  Code2Icon,
  Heading2Icon,
  ImageIcon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  QuoteIcon,
  SquareCodeIcon,
  type LucideIcon,
} from "lucide-react"

import { IconButton } from "@/components/IconButton"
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
  const tools: [Format, LucideIcon, string][] = [
    ["bold", BoldIcon, `${t`Bold`} (${mod} B)`],
    ["italic", ItalicIcon, `${t`Italic`} (${mod} I)`],
    ["heading", Heading2Icon, t`Heading`],
    ["link", LinkIcon, `${t`Link`} (${alt} K)`],
    ["bullets", ListIcon, t`Bulleted list`],
    ["numbers", ListOrderedIcon, t`Numbered list`],
    ["quote", QuoteIcon, t`Quote`],
    ["code", Code2Icon, t`Code`],
    ["codeblock", SquareCodeIcon, t`Code block`],
  ]
  return (
    <div role="toolbar" aria-label={t`Formatting`} className="-ms-1.5 flex flex-wrap gap-0.5">
      {tools.map(([id, Icon, label]) => (
        <IconButton key={id} label={label} onMouseDown={(e) => e.preventDefault()} onClick={() => onFormat(id)}>
          <Icon />
        </IconButton>
      ))}
      <IconButton
        label={`${t`Image`} (${alt} I)`}
        disabled={uploading}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onImage}
      >
        {uploading ? <Spinner /> : <ImageIcon />}
      </IconButton>
    </div>
  )
}
