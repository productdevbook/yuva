import { Trans } from "@lingui/react/macro"
import { Suspense } from "react"

import { Button } from "@/components/ui/button"
import { InputGroupAddon } from "@/components/ui/input-group"
import { ArticleChips } from "@/features/conversation/composer/ArticleChips"
import { AttachedFiles } from "@/features/conversation/composer/Attached"
import { dropFile, savedMailFile } from "@/features/conversation/composer/files"
import { MacroChips } from "@/features/conversation/composer/MacroChips"
import { MailSize } from "@/features/conversation/composer/MailSize"
import { SavedFileChips } from "@/features/conversation/composer/SavedFileChips"
import type { Reply } from "@/features/conversation/composer/useReply"
import { useCurrent } from "@/features/conversation/current"
import { Files } from "@/features/conversation/messages/Files"
import { lazy } from "@/lib/lazy"
import { storedFile, withoutPictures } from "@/lib/mailBody"

const DesignChip = lazy(() =>
  import("@/features/conversation/composer/DesignChip").then((m) => ({ default: m.DesignChip }))
)

export function Additions({ reply }: { reply: Reply }) {
  const { fields, set, note, design, kept, mailed, discardStored } = reply
  const { c } = useCurrent()
  return (
    <InputGroupAddon align="block-end" onClick={() => undefined} className="flex-wrap">
      <AttachedFiles files={fields.files} onRemove={(i) => set((f) => dropFile(f, i))} />
      <SavedFileChips files={fields.savedFiles} gone={reply.goneFile} onRemove={reply.removeSavedFile} />
      {!note && <Files items={kept} />}
      {!note && discardStored && (
        <Button variant="ghost" size="xs" onClick={discardStored}>
          <Trans>Discard</Trans>
        </Button>
      )}
      {mailed && (
        <MailSize files={[...kept.map(storedFile), ...fields.files, ...fields.savedFiles.map(savedMailFile)]} />
      )}
      {!note && <ArticleChips articles={fields.articles} onChange={(articles) => set({ articles })} />}
      {!note && fields.macro && <MacroChips pick={fields.macro} onChange={(macro) => set({ macro })} />}
      {design && (
        <Suspense fallback={null}>
          <DesignChip
            pick={design}
            onChange={(next) => set({ design: next })}
            conversationId={c.id}
            contactId={c.contact_id}
            body={withoutPictures(fields.body, kept.length + fields.files.length)}
          />
        </Suspense>
      )}
    </InputGroupAddon>
  )
}
