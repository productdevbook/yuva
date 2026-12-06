import { lazy, Suspense } from "react"

import type { Attachment } from "@/lib/api"

const AttachmentList = lazy(() =>
  import("@/features/conversation/messages/AttachmentList").then((m) => ({ default: m.AttachmentList }))
)

export function Attachments({ items }: { items: Attachment[] }) {
  if (items.length === 0) return null
  return (
    <Suspense fallback={<div className="h-14" />}>
      <AttachmentList items={items} />
    </Suspense>
  )
}
