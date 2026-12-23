import { useDraggable, useDroppable } from "@dnd-kit/core"
import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, ChevronUpIcon, CircleAlertIcon, EyeOffIcon, TriangleAlertIcon } from "lucide-react"

import { IconButton } from "@/components/IconButton"
import { useDesigner, useDrag } from "@/features/designs/designer/context"
import { BlockIcon } from "@/features/designs/designer/icons"
import { containerOf, ROOT, type Block } from "@/features/designs/doc"
import { plainText } from "@/features/designs/rich"
import { isWarning, useBlockNames } from "@/features/designs/text"
import { textOf } from "@/features/designs/versions"
import { cn } from "@/lib/utils"

const indent = (depth: number) => ({ paddingInlineStart: depth * 14 + 8 })

function DropHere({ container, depth }: { container: string; depth: number }) {
  const { drop } = useDrag()
  const { setNodeRef } = useDroppable({ id: `layer-drop:${container}`, data: { kind: "container", container } })
  return (
    <p
      ref={setNodeRef}
      style={indent(depth)}
      className={cn("py-1 text-xs text-muted-foreground", drop?.container === container && "bg-muted text-chart-1")}
    >
      <Trans>Empty</Trans>
    </p>
  )
}

function LayerList({ container, blocks, depth }: { container: string; blocks: Block[]; depth: number }) {
  const { drop } = useDrag()
  if (blocks.length === 0) return <DropHere container={container} depth={depth} />
  const line = (i: number) =>
    drop?.container === container && drop.index === i ? <div aria-hidden className="h-0.5 bg-chart-1" /> : null
  return (
    <>
      {blocks.map((b, i) => (
        <div key={b.id}>
          {line(i)}
          <Layer block={b} container={container} index={i} last={i === blocks.length - 1} depth={depth} />
        </div>
      ))}
      {line(blocks.length)}
    </>
  )
}

function Layer({
  block,
  container,
  index,
  last,
  depth,
}: {
  block: Block
  container: string
  index: number
  last: boolean
  depth: number
}) {
  const { t } = useLingui()
  const d = useDesigner()
  const names = useBlockNames()
  const drag = useDraggable({
    id: `layer:${block.id}`,
    data: { kind: "block", type: block.type, id: block.id },
    disabled: d.locked,
  })
  const over = useDroppable({ id: `layer-over:${block.id}`, data: { kind: "block", container, index, id: block.id } })
  const issues = d.issues.get(block.id) ?? []
  const text = plainText(textOf(block)) || names[block.type]
  return (
    <>
      <div className="group/layer flex items-center gap-0.5">
        <button
          ref={(el) => {
            drag.setNodeRef(el)
            over.setNodeRef(el)
          }}
          {...drag.listeners}
          {...drag.attributes}
          type="button"
          role="button"
          aria-current={d.selected === block.id || undefined}
          style={indent(depth)}
          className={cn(
            "flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md pe-2 text-start text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
            d.selected === block.id && "bg-muted font-medium"
          )}
          onClick={() => {
            d.select(block.id)
            document
              .querySelector(`[data-block="${block.id}"]`)
              ?.scrollIntoView({ block: "nearest", behavior: "smooth" })
          }}
        >
          <BlockIcon type={block.type} />
          <span className="min-w-0 flex-1 truncate">{text}</span>
          {block.hide && block.hide !== "none" && <EyeOffIcon className="size-3.5 shrink-0 text-muted-foreground" />}
          {issues.some((i) => !isWarning(i)) ? (
            <CircleAlertIcon className="size-3.5 shrink-0 text-late" aria-label={t`Has problems`} />
          ) : (
            issues.length > 0 && (
              <TriangleAlertIcon className="size-3.5 shrink-0 text-warn" aria-label={t`Has warnings`} />
            )
          )}
        </button>
        {!d.locked && (
          <>
            <IconButton label={t`Move up`} size="icon-xs" disabled={index === 0} onClick={() => d.nudge(block.id, -1)}>
              <ChevronUpIcon />
            </IconButton>
            <IconButton label={t`Move down`} size="icon-xs" disabled={last} onClick={() => d.nudge(block.id, 1)}>
              <ChevronDownIcon />
            </IconButton>
          </>
        )}
      </div>
      {block.type === "section" && (
        <LayerList container={containerOf("section", block.id)} blocks={block.blocks as Block[]} depth={depth + 1} />
      )}
      {block.type === "columns" &&
        block.columns.map((col, i) => {
          const n = i + 1
          const width = col.width
          return (
            <div key={i}>
              <p style={indent(depth + 1)} className="py-1 text-xs text-muted-foreground">
                <Trans>
                  Column {n} · {width}%
                </Trans>
              </p>
              <LayerList
                container={containerOf("column", block.id, i)}
                blocks={col.blocks as Block[]}
                depth={depth + 2}
              />
            </div>
          )
        })}
    </>
  )
}

export function Layers() {
  const { t } = useLingui()
  const { doc } = useDesigner()
  if (doc.blocks.length === 0)
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        <Trans>The mail is empty. Add a block to start.</Trans>
      </p>
    )
  return (
    <nav aria-label={t`Layers`}>
      <LayerList container={ROOT} blocks={doc.blocks} depth={0} />
    </nav>
  )
}
