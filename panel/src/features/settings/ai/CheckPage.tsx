import { Trans, useLingui } from "@lingui/react/macro"
import { Suspense, useState } from "react"
import { Navigate, useRoute, useRouter } from "@hamur/adapter-react"

import { Segments } from "@/components/SettingsBlocks"
import { SaveCard } from "@/components/SettingsCard"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { changedDocument, hasText, mayConfirm, NO_EDIT, unchecked } from "@/features/settings/ai/changes"
import { ReadState } from "@/features/settings/ai/DocumentState"
import { MarkedArea } from "@/features/settings/ai/MarkedArea"
import { useAiDocument, useAiDocumentMutations } from "@/features/settings/ai/queries"
import { checkLink, knowledgeLink, textLink, useAiError } from "@/features/settings/ai/text"
import { TheirVersion, useTextEdit } from "@/features/settings/ai/textEdit"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useMediaQuery } from "@/hooks/use-media-query"
import type { AiDocument } from "@/lib/api"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

const Original = lazy(() => import("@/features/settings/ai/Original").then((m) => ({ default: m.Original })))

type Pane = "text" | "original"

const PANE =
  "h-[calc(100svh-19rem)] min-h-80 min-w-0 overflow-y-auto outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"

function Check({ inboxId, saved }: { inboxId: string; saved: AiDocument }) {
  const { t } = useLingui()
  const { replace } = useRouter()
  const errorText = useAiError()
  const edit = useTextEdit(inboxId, saved)
  const { confirm } = useAiDocumentMutations(inboxId, saved.id)
  const [pane, setPane] = useState<Pane>("text")
  const [opened, setOpened] = useState(false)
  const beside = useMediaQuery("(min-width: 1024px)")
  const [seen, setSeen] = useState(saved.version)
  const [confirming, setConfirming] = useState(false)
  const { values, theirs, update } = edit
  if ((beside || pane === "text") && seen !== saved.version) setSeen(saved.version)
  const written = !!values.body.trim()
  const busy = update.isPending || confirming
  const seenNow = mayConfirm(saved, seen)
  const save = async () => {
    const doc = await edit.save()
    if (doc) setSeen(doc.version)
    return doc
  }
  const right = async () => {
    setConfirming(true)
    try {
      const doc = edit.changed ? await save() : saved
      if (!doc?.version) return
      await confirm.mutateAsync(doc.version)
      void replace(knowledgeLink(inboxId), { block: false })
    } finally {
      setConfirming(false)
    }
  }
  const error = theirs
    ? t`Someone saved this text while you were editing.`
    : changedDocument(confirm.error) || (unchecked(saved) && !seenNow && !busy)
      ? t`Someone changed this text. Check it again.`
      : errorText(update.error ?? confirm.error)
  return (
    <SaveCard
      changed={edit.changed}
      ready={written}
      saving={busy}
      error={error}
      extra={
        theirs ? (
          <TheirVersion edit={edit} />
        ) : (
          unchecked(saved) && (
            <Button
              type="button"
              size="sm"
              className="max-sm:h-10"
              variant={edit.changed ? "outline" : "default"}
              disabled={busy || !written || !seenNow}
              onClick={() => void right().catch(() => {})}
            >
              {confirming && <Spinner data-icon="inline-start" />}
              <Trans>The text is right</Trans>
            </Button>
          )
        )
      }
      onCancel={busy ? undefined : () => edit.settle(NO_EDIT)}
      onSave={() => void save().catch(() => {})}
      text={<Trans>Numbers, dates and addresses are marked. Compare them with the original.</Trans>}
      rows={
        <>
          <div className="border-t px-4 py-2 lg:hidden">
            <Segments<Pane>
              label={saved.title}
              value={pane}
              options={[
                ["text", t`Text`],
                ["original", t`Original`],
              ]}
              onChange={(next) => {
                setPane(next)
                if (next === "original") setOpened(true)
              }}
            />
          </div>
          <div className="grid border-t lg:grid-cols-2">
            <div className={cn(PANE, pane !== "text" && "max-lg:hidden")}>
              <MarkedArea
                aria-label={t`Text`}
                maxLength={400_000}
                locale={saved.locale}
                readOnly={confirming}
                value={values.body}
                onChange={(body) => {
                  confirm.reset()
                  edit.set({ body })
                }}
              />
            </div>
            <div
              role="region"
              aria-label={t`Original`}
              tabIndex={0}
              className={cn(PANE, "bg-muted lg:border-s", pane !== "original" && "max-lg:hidden")}
            >
              {(beside || opened) && (
                <Suspense fallback={<Spinner className="mx-auto my-8" />}>
                  <Original document={saved} />
                </Suspense>
              )}
            </div>
          </div>
        </>
      }
    />
  )
}

export function CheckPage() {
  const { t } = useLingui()
  const { canManage } = useSession()
  const { inboxId, documentId } = useRoute("settings-ai-inboxId-texts-documentId-check").params
  const document = useAiDocument(documentId, true)
  const saved = document.data
  const text = textLink(inboxId, documentId)
  if (saved && saved.inbox_id !== inboxId) return <Navigate to={checkLink(saved.inbox_id, documentId)} replace />
  if (!canManage || (saved && (saved.kind !== "pdf" || !hasText(saved)))) return <Navigate to={text} replace />
  return (
    <SettingsPage
      part="ai"
      wide
      back={{ label: saved?.title ?? t`Text`, to: text }}
      title={t`Check the text`}
      meta={saved && <ReadState state={saved.state} />}
    >
      <Loaded query={document}>{(doc) => <Check key={doc.id} inboxId={inboxId} saved={doc} />}</Loaded>
    </SettingsPage>
  )
}
