import { DndContext, DragOverlay } from "@dnd-kit/core"
import { Trans, useLingui } from "@lingui/react/macro"
import { TriangleAlertIcon } from "lucide-react"
import { Suspense, useRef, useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SheetPage } from "@/components/SheetPage"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useAutosave } from "@/features/designs/designer/autosave"
import type { Boot } from "@/features/designs/designer/boot"
import { Blocks } from "@/features/designs/designer/Blocks"
import { BlockSettings } from "@/features/designs/designer/BlockSettings"
import { Canvas, DragLabel } from "@/features/designs/designer/Canvas"
import { Checks } from "@/features/designs/designer/Checks"
import { DesignerContext, DragContext } from "@/features/designs/designer/context"
import { DesignerHeader, type DesignerMode } from "@/features/designs/designer/DesignerHeader"
import { useHistory } from "@/features/designs/designer/history"
import { ImageLibrary } from "@/features/designs/designer/ImageLibrary"
import { LanguageBar } from "@/features/designs/designer/LanguageBar"
import { MailSettings } from "@/features/designs/designer/MailSettings"
import { PhoneTexts } from "@/features/designs/designer/PhoneTexts"
import { Preview } from "@/features/designs/designer/Preview"
import { TextTools } from "@/features/designs/designer/TextTools"
import { showBlock, useDesignEditing, versionOf } from "@/features/designs/designer/useDesign"
import { useDesignActions } from "@/features/designs/designer/useDesignActions"
import { useDragging } from "@/features/designs/designer/useDragging"
import { useEditKeys } from "@/features/designs/designer/useEditKeys"
import { useIssues, useMailRender } from "@/features/designs/designer/useIssues"
import { Versions } from "@/features/designs/designer/Versions"
import { findBlock } from "@/features/designs/doc"
import { designLink } from "@/features/designs/designQueries"
import { versions } from "@/features/designs/versions"
import { useAddress } from "@/hooks/use-address"
import { useIsMobile } from "@/hooks/use-mobile"
import type { EmailDesign, EmailDesignIssue } from "@/lib/api"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

const ConflictDialog = lazy(() =>
  import("@/features/designs/designer/ConflictDialog").then((m) => ({ default: m.ConflictDialog }))
)
const LanguagesDialog = lazy(() =>
  import("@/features/designs/designer/LanguagesDialog").then((m) => ({ default: m.LanguagesDialog }))
)
const TestDesign = lazy(() => import("@/features/designs/designer/TestDesign").then((m) => ({ default: m.TestDesign })))

type Panel = "checks" | "versions" | "languages" | "test"

export function DesignerScreen({ initial, boot }: { initial: EmailDesign; boot: Boot }) {
  const { t } = useLingui()
  const { workspaceId } = useSession()
  const { navigate } = useRouter()
  const phone = useIsMobile()
  const inboxes = useInboxes().data ?? []
  const { params } = useAddress()
  const history = useHistory(boot.state)
  const { state, commit } = history
  const [mode, setMode] = useState<DesignerMode>("edit")
  const [dark, setDark] = useState(false)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [library, setLibrary] = useState<string | null>(null)
  const altFocus = useRef("")
  const palette = useRef<HTMLDivElement>(null)
  const readOnly = state.document.schema !== 1
  const save = useAutosave({
    ws: workspaceId,
    design: initial,
    base: boot.base,
    state,
    enabled: !readOnly,
    initialConflict: boot.conflict,
  })
  const [lang, setLang] = useState(() => params.get("lang"))
  const locale = versions(state.document)
    .slice(1)
    .includes(lang ?? "")
    ? lang
    : null
  const render = useMailRender(state, locale, mode !== "edit", dark)
  const issues = useIssues(save, render)
  const { designer, add } = useDesignEditing({
    history,
    locale,
    setLocale: setLang,
    dark,
    issues,
    openLibrary: setLibrary,
  })
  const { doc, original, selected } = designer
  const block = selected ? findBlock(doc, selected) : null
  const dragging = useDragging(designer, add)
  const actions = useDesignActions({ initial, history, save })

  const toggle = (p: Panel) => setPanel((cur) => (cur === p ? null : p))
  const showIssue = (i: EmailDesignIssue) => {
    const of = versionOf(i)
    setMode("edit")
    setPanel(null)
    if (of) designer.setLocale(of === original.locale ? null : of)
    designer.select(i.block_id ?? null)
    if (i.block_id) showBlock(i.block_id, "center")
  }
  useEditKeys(designer, {
    undo: history.undo,
    redo: history.redo,
    save: actions.saveVersion,
    dragging: dragging.drag.dragging,
  })

  const nextLanguage = () => {
    const tags = versions(original)
    const next = tags[(tags.indexOf(locale ?? tags[0]) + 1) % tags.length]
    designer.setLocale(!next || next === tags[0] ? null : next)
  }
  const focusBlocks = () => {
    setMode("edit")
    requestAnimationFrame(() => palette.current?.querySelector<HTMLButtonElement>("[data-add]")?.focus())
  }
  const side =
    panel === "checks" ? (
      <Checks size={render.data?.size_bytes} issues={issues} doc={doc} onShow={showIssue} />
    ) : panel === "versions" ? (
      <Versions
        designId={initial.id}
        inboxId={state.inbox_id}
        current={save.version()}
        restoring={actions.restoring}
        error={actions.restoreError}
        onRestore={actions.restore}
      />
    ) : null

  return (
    <DesignerContext.Provider value={designer}>
      <div className="flex min-h-0 flex-1 flex-col">
        <DragContext.Provider value={dragging.drag}>
          <DndContext {...dragging.handlers}>
            <div className="flex min-h-0 flex-1">
              {mode === "edit" && !phone && <Blocks list={palette} onAdd={add} />}
              <main className="flex min-w-0 flex-1 flex-col">
                <DesignerHeader
                  name={state.name}
                  onName={(name) => commit({ ...state, name }, "name")}
                  onNameDone={() => !state.name.trim() && commit({ ...state, name: initial.name })}
                  readOnly={readOnly}
                  phone={phone}
                  mode={mode}
                  onMode={setMode}
                  dark={dark}
                  onDark={() => setDark(!dark)}
                  status={save.status}
                  issues={issues}
                  history={history}
                  actions={[
                    { id: "design-blocks", label: t`Add a block`, keys: "a", run: focusBlocks, quiet: true },
                    {
                      id: "design-move",
                      label: t`Move the block`,
                      keys: "m",
                      run: () =>
                        selected &&
                        document.querySelector<HTMLElement>(`[data-block="${selected}"] > [data-handle]`)?.focus(),
                      quiet: true,
                    },
                    {
                      id: "design-settings",
                      label: t`Design settings`,
                      keys: "t",
                      run: () => designer.select(null),
                      quiet: true,
                    },
                    {
                      id: "design-image",
                      label: t`Choose an image`,
                      keys: "i",
                      run: () => block?.type === "image" && !designer.locked && setLibrary(block.id),
                      quiet: true,
                    },
                    { id: "design-language", label: t`Next language`, keys: "l", run: nextLanguage, quiet: true },
                    ...(readOnly
                      ? []
                      : [{ id: "design-languages", label: t`Languages`, keys: "L", run: () => toggle("languages") }]),
                    { id: "design-versions", label: t`Versions`, keys: "v", run: () => toggle("versions") },
                  ]}
                  rest={actions.menu}
                  onChecks={() => toggle("checks")}
                  onRetry={() => void save.flush()}
                  onTest={() => void save.flush().then(() => setPanel("test"))}
                  onSaveVersion={doc.schema === 1 ? actions.saveVersion : undefined}
                />
                <LanguageBar onEdit={readOnly || phone ? undefined : () => setPanel("languages")} />
                {readOnly && (
                  <Alert className="m-3 w-auto">
                    <TriangleAlertIcon />
                    <AlertDescription>
                      <Trans>
                        A newer version of Yuva made this design. You can look at it here, but not change it.
                      </Trans>
                    </AlertDescription>
                  </Alert>
                )}
                {save.status === "invalid" && save.errors.length === 0 && (
                  <ErrorAlert error={save.problem} className="m-3 w-auto" />
                )}
                {phone && (
                  <p className="border-b px-4 py-2 text-sm text-muted-foreground">
                    <Trans>
                      On a phone you can change the texts and look at the mail. Blocks and layout are changed on a
                      computer.
                    </Trans>
                  </p>
                )}
                {mode === "edit" && phone ? (
                  <PhoneTexts />
                ) : mode === "edit" ? (
                  <>
                    {!readOnly && <TextTools owner={selected} />}
                    <div className="min-h-0 flex-1 overflow-y-auto">
                      <Canvas />
                    </div>
                  </>
                ) : (
                  <div className="min-h-0 flex-1 overflow-y-auto">
                    <Preview
                      html={render.data?.html}
                      width={doc.theme.width}
                      phone={mode === "phone"}
                      dark={dark}
                      error={render.error}
                      stale={render.stale}
                    />
                  </div>
                )}
              </main>
              {mode === "edit" && !phone && (
                <aside aria-label={t`Settings`} className="w-64 shrink-0 overflow-y-auto border-s lg:w-[300px]">
                  {block ? (
                    <BlockSettings key={`${block.id}${locale}`} block={block} />
                  ) : (
                    <p className="px-4 py-8 text-center text-sm text-ink-quiet">
                      <Trans>Select a block to edit it.</Trans>
                    </p>
                  )}
                  <section aria-labelledby="designer-design" className="border-t">
                    <h2 id="designer-design" className="flex h-12 items-center px-4 font-semibold">
                      <Trans>Design</Trans>
                    </h2>
                    <MailSettings state={state} onState={(s) => commit(s)} />
                  </section>
                </aside>
              )}
            </div>
            <DragOverlay dropAnimation={null}>{dragging.dragged && <DragLabel type={dragging.dragged} />}</DragOverlay>
          </DndContext>
        </DragContext.Provider>
      </div>
      {side && (
        <SheetPage
          title={panel === "checks" ? <Trans>Checks</Trans> : <Trans>Versions</Trans>}
          onClose={() => setPanel(null)}
        >
          {side}
        </SheetPage>
      )}
      <Suspense fallback={null}>
        {panel === "languages" && (
          <LanguagesDialog
            suggested={
              inboxes.find((i) => i.id === state.inbox_id)?.default_locale ?? inboxes[0]?.default_locale ?? "en"
            }
            onClose={() => setPanel(null)}
          />
        )}
        {panel === "test" && <TestDesign designId={initial.id} state={state} onClose={() => setPanel(null)} />}
        {save.conflict && (
          <ConflictDialog
            theirs={save.conflict}
            busy={actions.copying}
            onTheirs={actions.loadTheirs}
            onMine={() => save.conflict && save.resolve.mine(save.conflict)}
            onCopy={() => actions.keepCopy((id) => void navigate(designLink(id)))}
            onDownload={actions.download}
          />
        )}
      </Suspense>
      {library && (
        <ImageLibrary
          current={(findBlock(doc, library) as { image_id?: string } | null)?.image_id}
          onPick={(image) => {
            const target = findBlock(doc, library)
            setLibrary(null)
            if (target?.type !== "image" || target.image_id === image.id) return
            designer.update(target.id, target.decorative ? { image_id: image.id } : { image_id: image.id, alt: "" })
            altFocus.current = target.decorative ? "" : `alt-${target.id}`
          }}
          onClose={() => setLibrary(null)}
          finalFocus={() => document.getElementById(altFocus.current) ?? true}
        />
      )}
      {actions.dialog}
    </DesignerContext.Provider>
  )
}
