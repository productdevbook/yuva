import { useMemo, useState } from "react"

import { useMessageEmail } from "@/features/conversation/queries"
import { useNear } from "@/hooks/use-near"
import { useResetState } from "@/hooks/use-reset-state"
import { attachmentUrl, type Message } from "@/lib/api"
import { placedContentIds, useDark } from "@/lib/emailParts"
import { useEmailView } from "@/lib/emailView"
import { useSession } from "@/lib/session"

export const ORIGINAL_HEIGHT = 240

function isInlineImage(a: Message["attachments"][number]) {
  return !!a.content_id && a.content_type.startsWith("image/") && a.content_type !== "image/svg+xml"
}

export function inlineImages(m: Message, workspaceId: string) {
  return new Map(m.attachments.filter(isInlineImage).map((a) => [a.content_id!, attachmentUrl(a, workspaceId)]))
}

export function listedFiles(m: Message, html: string | undefined, inline: ReadonlyMap<string, string>) {
  const placed = html && inline.size > 0 ? placedContentIds(html) : new Set<string>()
  return m.attachments.filter(
    (a) => !(a.inline && a.content_id && inline.has(a.content_id) && placed.has(a.content_id))
  )
}

export function useMail(m: Message, expandQuoted: boolean, imagesShown: Set<string>) {
  const { workspaceId } = useSession()
  const [quotedOwn, setQuotedOwn] = useResetState<boolean | null>(null, expandQuoted)
  const [images, setImages] = useState(() => imagesShown.has(m.id))
  const [originalOwn, setOriginalOwn] = useState<boolean | null>(null)
  const [asSent, setAsSent] = useState(false)
  const dark = useDark()
  const preferred = useEmailView()
  const [slot, setSlot] = useState<HTMLDivElement | null>(null)
  const quotedWanted = !!m.email?.quoted && (quotedOwn ?? expandQuoted)
  const wantOriginal = !!m.html && !!m.email?.raw && (originalOwn ?? preferred === "original")
  const near = useNear(slot, wantOriginal && originalOwn === null)
  const detail = useMessageEmail(m.id, quotedWanted || (wantOriginal && (near || originalOwn !== null)))
  const waiting = wantOriginal && !detail.data && !detail.error
  const originalHtml = wantOriginal ? detail.data?.original_html : undefined
  const canOriginal = !!m.html && !!m.email?.raw && !(detail.data && !detail.data.original_html)
  const quotedShown = quotedWanted && !originalHtml
  const full = quotedShown || originalHtml ? detail.data : undefined
  const html = originalHtml ?? (full ? full.full_html : m.html)
  const text = full ? full.full_text : m.body
  const remote = !!html && !!(full ? full.has_remote_images : m.email?.has_remote_images)
  const inline = useMemo(() => inlineImages(m, workspaceId), [m, workspaceId])
  const listed = useMemo(() => listedFiles(m, html, inline), [m, html, inline])
  return {
    m,
    slot: setSlot,
    dark,
    waiting,
    originalHtml,
    canOriginal,
    quotedShown,
    html,
    text,
    remote,
    images,
    asSent,
    inline,
    listed,
    heightKey: `${m.id}:original`,
    loadingQuoted: quotedShown && !waiting && detail.isPending,
    error: (quotedShown || wantOriginal) && detail.error,
    showImages: () => {
      imagesShown.add(m.id)
      setImages(true)
    },
    toggleAsSent: () => setAsSent((x) => !x),
    toggleQuoted: () => setQuotedOwn(!quotedShown),
    toggleOriginal: () => {
      setOriginalOwn(!originalHtml)
      if (!originalHtml && detail.error) void detail.refetch()
    },
  }
}

export type Mail = ReturnType<typeof useMail>
