import { Suspense } from "react"

import { InputGroupAddon } from "@/components/ui/input-group"
import { ArticleChips } from "@/features/conversation/composer/ArticleChips"
import { AttachedFiles } from "@/features/conversation/composer/Attached"
import { MacroChips } from "@/features/conversation/composer/MacroChips"
import type { Reply } from "@/features/conversation/composer/useReply"
import { useCurrent } from "@/features/conversation/current"
import { lazy } from "@/lib/lazy"

const DesignChip = lazy(() =>
  import("@/features/conversation/composer/DesignChip").then((m) => ({ default: m.DesignChip }))
)

export function Additions({ reply: { fields, set, note, design } }: { reply: Reply }) {
  const { c } = useCurrent()
  return (
    <InputGroupAddon align="block-end" onClick={() => undefined} className="flex-wrap">
      <AttachedFiles files={fields.files} onChange={(files) => set({ files })} />
      {!note && <ArticleChips articles={fields.articles} onChange={(articles) => set({ articles })} />}
      {!note && fields.macro && <MacroChips pick={fields.macro} onChange={(macro) => set({ macro })} />}
      {design && (
        <Suspense fallback={null}>
          <DesignChip
            pick={design}
            onChange={(next) => set({ design: next })}
            conversationId={c.id}
            contactId={c.contact_id}
            body={fields.body}
          />
        </Suspense>
      )}
    </InputGroupAddon>
  )
}
