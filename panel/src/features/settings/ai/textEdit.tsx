import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { PanelDialog } from "@/components/PanelDialog"
import { KeyValues } from "@/components/SettingsBlocks"
import { Button } from "@/components/ui/button"
import {
  afterSave,
  changedFields,
  keepMine,
  NO_EDIT,
  openText,
  textUpdate,
  toldOf,
  type TextFields,
} from "@/features/settings/ai/changes"
import { ToldText } from "@/features/settings/ai/DocumentState"
import { useAiDocumentMutations } from "@/features/settings/ai/queries"
import type { AiDocument } from "@/lib/api"
import { useLanguageName } from "@/lib/format"

const EMPTY: TextFields = { title: "", locale: "", audience: "", body: "" }

export function useTextEdit(inboxId: string, saved: AiDocument | undefined, empty = EMPTY) {
  const { update } = useAiDocumentMutations(inboxId, saved?.id ?? "")
  const [edit, setEdit] = useState(NO_EDIT)
  const { from, base, values, theirs } = openText(saved, edit, empty)
  const sent = { ...values, title: values.title.trim() }
  return {
    values,
    theirs,
    update,
    changed: Object.keys(changedFields(base, sent)).length > 0,
    set: (change: Partial<TextFields>) => setEdit({ from, draft: changedFields(base, { ...values, ...change }) }),
    settle: (next: typeof edit) => {
      update.reset()
      setEdit(next)
    },
    keep: () => {
      update.reset()
      if (theirs) setEdit(keepMine(edit, theirs))
    },
    save: async () => {
      if (!from || theirs) return undefined
      const doc = await update.mutateAsync(textUpdate(from, sent))
      setEdit((now) => afterSave(base, edit, now, doc))
      return doc
    },
  }
}

export function WholeText({ text }: { text: AiDocument }) {
  const { t } = useLingui()
  const language = useLanguageName()
  return (
    <>
      <KeyValues
        rows={[
          [t`Language`, language(text.locale)],
          [t`Who may be told`, <ToldText key="audience" told={toldOf(text)} />],
        ]}
      />
      <p className="text-sm break-words whitespace-pre-wrap" dir="auto">
        {text.body}
      </p>
    </>
  )
}

export function TheirVersion({ edit }: { edit: ReturnType<typeof useTextEdit> }) {
  const [looking, setLooking] = useState(false)
  const { theirs } = edit
  if (!theirs) return null
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setLooking(true)}>
        <Trans>Look at their version</Trans>
      </Button>
      {looking && (
        <PanelDialog title={theirs.title} onClose={() => setLooking(false)} className="sm:max-w-3xl">
          <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto">
            <WholeText text={theirs} />
          </div>
          <div className="flex justify-end">
            <Button type="button" variant="outline" onClick={() => setLooking(false)}>
              <Trans>Close</Trans>
            </Button>
          </div>
        </PanelDialog>
      )}
      <Button type="button" variant="outline" size="sm" onClick={() => edit.settle(NO_EDIT)}>
        <Trans>Use their version</Trans>
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={edit.keep}>
        <Trans>Keep mine</Trans>
      </Button>
    </>
  )
}
