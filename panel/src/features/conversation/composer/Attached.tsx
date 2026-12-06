import { useLingui } from "@lingui/react/macro"
import { PaperclipIcon, XIcon } from "lucide-react"
import { useCallback } from "react"

import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment"
import { formatBytes } from "@/lib/format"

function Thumb({ file }: { file: File }) {
  const image = file.type.startsWith("image/") && file.type !== "image/svg+xml"
  const show = useCallback(
    (el: HTMLImageElement) => {
      const url = URL.createObjectURL(file)
      el.src = url
      return () => URL.revokeObjectURL(url)
    },
    [file]
  )
  return (
    <AttachmentMedia variant={image ? "image" : "icon"}>
      {image ? <img ref={show} alt="" /> : <PaperclipIcon />}
    </AttachmentMedia>
  )
}

export function AttachedFiles({ files, onChange }: { files: File[]; onChange: (files: File[]) => void }) {
  const { t, i18n } = useLingui()
  if (files.length === 0) return null
  return (
    <AttachmentGroup className="max-w-full flex-wrap">
      {files.map((f, i) => {
        const { name } = f
        return (
          <Attachment key={`${name}-${i}`} size="xs" className="max-w-60">
            <Thumb file={f} />
            <AttachmentContent>
              <AttachmentTitle>{name}</AttachmentTitle>
              <AttachmentDescription>{formatBytes(f.size, i18n.locale)}</AttachmentDescription>
            </AttachmentContent>
            <AttachmentActions>
              <AttachmentAction
                aria-label={t`Remove ${name}`}
                onClick={() => onChange(files.filter((_, j) => j !== i))}
              >
                <XIcon />
              </AttachmentAction>
            </AttachmentActions>
          </Attachment>
        )
      })}
    </AttachmentGroup>
  )
}
