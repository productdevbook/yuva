import { useDraggable, useDroppable } from "@dnd-kit/core"
import { Trans, useLingui } from "@lingui/react/macro"
import { useCallback } from "react"
import { EyeOffIcon, GripVerticalIcon, LanguagesIcon, LockIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { BlockBody } from "@/features/designs/designer/BlockBody"
import { useDesigner, useDrag } from "@/features/designs/designer/context"
import { BlockIcon } from "@/features/designs/designer/icons"
import { FONTS, paddingOf } from "@/features/designs/designer/look"
import { ROOT, type Block } from "@/features/designs/doc"
import { isWarning, useBlockNames } from "@/features/designs/text"
import { footerInEnglish, versions } from "@/features/designs/versions"
import { cn } from "@/lib/utils"

type Place = { container: string; index: number; nested: boolean }

function DropLine({ show }: { show: boolean }) {
  return show ? <div aria-hidden className="relative z-20 -my-0.5 h-1 rounded-full bg-chart-1" /> : null
}

function EmptyDrop({ container, children }: { container: string; children: React.ReactNode }) {
  const { drop, dragging } = useDrag()
  const { setNodeRef } = useDroppable({ id: `drop:${container}`, data: { kind: "container", container } })
  return (
    <p
      ref={setNodeRef}
      className={cn(
        "rounded-md border border-dashed border-current/30 px-3 py-6 text-center font-sans text-sm opacity-60",
        dragging && "opacity-100",
        drop?.container === container && "border-chart-1 text-chart-1"
      )}
    >
      {children}
    </p>
  )
}

export function BlockList({ container, blocks, nested }: Omit<Place, "index"> & { blocks: Block[] }) {
  const { drop } = useDrag()
  const at = drop?.container === container ? drop.index : -1
  if (blocks.length === 0)
    return (
      <EmptyDrop container={container}>
        {container === ROOT ? (
          <Trans>Drag a block here, or pick one from the list.</Trans>
        ) : (
          <Trans>Drop blocks here</Trans>
        )}
      </EmptyDrop>
    )
  return (
    <div className="flex flex-col">
      {blocks.map((b, i) => (
        <div key={b.id}>
          <DropLine show={at === i} />
          <BlockView block={b} container={container} index={i} nested={nested} />
        </div>
      ))}
      <DropLine show={at === blocks.length} />
    </div>
  )
}

function BlockView({ block, container, index, nested }: Place & { block: Block }) {
  const { t } = useLingui()
  const d = useDesigner()
  const names = useBlockNames()
  const kind = names[block.type]
  const selected = d.selected === block.id
  const { setNodeRef, setActivatorNodeRef, listeners, attributes, isDragging } = useDraggable({
    id: block.id,
    data: { kind: "block", type: block.type, id: block.id },
    disabled: d.locked,
  })
  const { setNodeRef: setOverRef } = useDroppable({
    id: `over:${block.id}`,
    data: { kind: "block", container, index, id: block.id },
  })
  const setRefs = useCallback(
    (el: HTMLElement | null) => {
      setNodeRef(el)
      setOverRef(el)
    },
    [setNodeRef, setOverRef]
  )
  const broken = d.issues.get(block.id)?.some((i) => !isWarning(i))
  const untranslated = d.missing.has(block.id)
  const hidden = block.hide && block.hide !== "none" ? block.hide : null
  const [top, right, bottom, left] = paddingOf(block, nested)
  return (
    <div
      ref={setRefs}
      data-block={block.id}
      className={cn(
        "relative outline-1 -outline-offset-1 outline-transparent",
        selected
          ? "z-10 outline-2 outline-chart-1"
          : broken
            ? "outline-2 outline-destructive outline-dashed"
            : "[&:hover:not(:has([data-block]:hover))]:outline-chart-1",
        "[&:hover:not(:has([data-block]:hover))>[data-handle]]:opacity-100",
        isDragging && "opacity-40"
      )}
      style={{
        background: block.background,
        padding: `${top}px ${right}px ${bottom}px ${left}px`,
        borderRadius: block.type === "section" ? (block.border_radius ?? d.doc.theme.radius ?? 0) : undefined,
      }}
      onClick={(e) => {
        e.stopPropagation()
        d.select(block.id)
      }}
    >
      {!d.locked && (
        <Button
          ref={setActivatorNodeRef}
          {...listeners}
          {...attributes}
          tabIndex={selected ? 0 : -1}
          data-handle
          variant="secondary"
          size="xs"
          aria-label={t`Drag ${kind}`}
          className={cn(
            "absolute -top-3 start-1 z-20 cursor-grab touch-none font-sans opacity-0 focus-visible:opacity-100 active:cursor-grabbing",
            selected && "opacity-100"
          )}
        >
          <GripVerticalIcon data-icon="inline-start" />
          {kind}
        </Button>
      )}
      {(hidden || untranslated) && (
        <span className="absolute end-1 top-1 z-20 flex gap-1 font-sans">
          {untranslated && (
            <Badge variant="secondary">
              <LanguagesIcon />
              <Trans>Not translated</Trans>
            </Badge>
          )}
          {hidden && (
            <Badge variant="secondary">
              <EyeOffIcon />
              {hidden === "mobile" ? <Trans>Hidden on phones</Trans> : <Trans>Hidden on wide screens</Trans>}
            </Badge>
          )}
        </span>
      )}
      <div className={cn((hidden === "desktop" || untranslated) && "opacity-50")}>
        <BlockBody block={block} />
      </div>
    </div>
  )
}

function RequiredFooter() {
  const { colors, locale, original, doc } = useDesigner()
  const version = locale ?? original.locale
  return (
    <p
      className="mx-auto mt-4 max-w-full px-6 text-center font-sans text-xs"
      style={{ width: doc.theme.width, color: colors.muted }}
    >
      <LockIcon className="me-1 inline size-3 align-[-2px]" aria-hidden />
      <Trans>
        Added to every mail: your legal name and postal address, why the person gets the mail, and the unsubscribe and
        preference links.
      </Trans>{" "}
      {version && versions(original).length > 0 && footerInEnglish(version) && (
        <Trans>This version gets it in English: Yuva has no footer words in its language.</Trans>
      )}
    </p>
  )
}

export function Canvas() {
  const { doc, colors, select } = useDesigner()
  const { theme } = doc
  return (
    <div className="min-h-full px-4 py-8" style={{ background: colors.page }} onClick={() => select(null)}>
      <div
        className="mx-auto max-w-full py-3"
        dir={theme.direction === "rtl" || theme.direction === "ltr" ? theme.direction : undefined}
        style={
          {
            width: theme.width,
            background: colors.card,
            borderRadius: theme.radius ?? 0,
            fontFamily: FONTS[theme.font],
            color: colors.text,
            "--email-link": colors.link,
          } as React.CSSProperties
        }
      >
        <BlockList container={ROOT} blocks={doc.blocks} nested={false} />
      </div>
      <RequiredFooter />
    </div>
  )
}

export function DragLabel({ type }: { type: Block["type"] }) {
  const names = useBlockNames()
  return (
    <Badge variant="secondary">
      <BlockIcon type={type} />
      {names[type]}
    </Badge>
  )
}
