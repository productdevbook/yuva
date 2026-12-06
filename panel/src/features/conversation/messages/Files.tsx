import { useLingui } from "@lingui/react/macro"
import { DownloadIcon, PaperclipIcon } from "lucide-react"

import {
  Attachment,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentTitle,
  AttachmentTrigger,
} from "@/components/ui/attachment"
import { attachmentUrl, type Attachment as FileItem } from "@/lib/api"
import { formatBytes } from "@/lib/format"
import { useSession } from "@/lib/session"

function File({ a }: { a: FileItem }) {
  const { t, i18n } = useLingui()
  const { workspaceId } = useSession()
  const url = attachmentUrl(a, workspaceId)
  const image = a.content_type.startsWith("image/") && a.content_type !== "image/svg+xml"
  return (
    <Attachment size="sm" orientation={image ? "vertical" : "horizontal"} className="max-w-72">
      <AttachmentMedia variant={image ? "image" : "icon"}>
        {image ? <img src={url} alt={a.filename} loading="lazy" /> : <PaperclipIcon />}
      </AttachmentMedia>
      <AttachmentContent>
        <AttachmentTitle>{a.filename}</AttachmentTitle>
        <AttachmentDescription>{formatBytes(a.size, i18n.locale)}</AttachmentDescription>
      </AttachmentContent>
      {!image && (
        <AttachmentActions>
          <DownloadIcon className="size-4 text-muted-foreground" />
        </AttachmentActions>
      )}
      <AttachmentTrigger
        render={<a href={url} {...(image ? { target: "_blank", rel: "noreferrer" } : { download: a.filename })} />}
        aria-label={image ? t`Open ${a.filename}` : t`Download ${a.filename}`}
      />
    </Attachment>
  )
}

export function Files({ items }: { items: FileItem[] }) {
  if (items.length === 0) return null
  return (
    <AttachmentGroup className="max-w-full flex-wrap">
      {items.map((a) => (
        <File key={a.id} a={a} />
      ))}
    </AttachmentGroup>
  )
}
