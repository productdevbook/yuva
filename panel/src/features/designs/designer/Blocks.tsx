import { useDraggable } from "@dnd-kit/core"
import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { useDesigner } from "@/features/designs/designer/context"
import { BlockIcon } from "@/features/designs/designer/icons"
import { Layers } from "@/features/designs/designer/Layers"
import { LayoutNote } from "@/features/designs/designer/LayoutNote"
import { BLOCK_TYPES, hasMessageBlock, type BlockType } from "@/features/designs/doc"
import { useBlockHints, useBlockNames } from "@/features/designs/text"

function NewBlock({ type, onAdd }: { type: BlockType; onAdd: (type: BlockType) => void }) {
  const { t } = useLingui()
  const names = useBlockNames()
  const hints = useBlockHints()
  const { locked, doc } = useDesigner()
  const used = type === "message" && hasMessageBlock(doc)
  const { setNodeRef, listeners } = useDraggable({
    id: `new:${type}`,
    data: { kind: "new", type },
    disabled: locked || used,
  })
  return (
    <Button
      ref={setNodeRef}
      onPointerDown={listeners?.onPointerDown as React.PointerEventHandler<HTMLButtonElement> | undefined}
      variant="ghost"
      role="menuitem"
      className="cursor-grab touch-none justify-start active:cursor-grabbing"
      disabled={locked || used}
      title={used ? t`A design can hold one message block.` : hints[type]}
      onClick={() => onAdd(type)}
    >
      <BlockIcon type={type} />
      {names[type]}
    </Button>
  )
}

export function Blocks({
  onAdd,
  list,
}: {
  onAdd: (type: BlockType) => void
  list: React.RefObject<HTMLDivElement | null>
}) {
  const { t } = useLingui()
  const { doc, locked } = useDesigner()
  const [adding, setAdding] = useState(false)
  const count = doc.blocks.length
  return (
    <aside aria-label={t`Blocks`} className="flex w-52 shrink-0 flex-col overflow-y-auto border-e lg:w-[260px]">
      <div className="flex min-h-12 items-center gap-2 border-b px-4">
        <h2 className="font-semibold">
          <Trans>Blocks</Trans>
        </h2>
        <span className="text-[13px] text-ink-quiet tabular-nums">{count}</span>
      </div>
      <div className="flex flex-col gap-3 p-2">
        <LayoutNote />
        <Layers />
      </div>
      <div ref={list} className="relative mt-auto p-4">
        {adding && (
          <>
            <button
              type="button"
              aria-label={t`Close`}
              tabIndex={-1}
              className="fixed inset-0 z-10 cursor-default"
              onClick={() => setAdding(false)}
            />
            <div
              role="menu"
              aria-label={t`Add block`}
              className="absolute inset-x-4 bottom-16 z-20 flex max-h-[60vh] flex-col overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg"
              onKeyDown={(e) => {
                if (e.key !== "Escape") return
                setAdding(false)
                list.current?.querySelector<HTMLButtonElement>("[data-add]")?.focus()
              }}
            >
              {BLOCK_TYPES.map((type) => (
                <NewBlock
                  key={type}
                  type={type}
                  onAdd={(x) => {
                    setAdding(false)
                    onAdd(x)
                  }}
                />
              ))}
              <p className="px-2.5 py-2 text-xs text-muted-foreground">
                <Trans>
                  Drag a block onto the mail, or press Enter to add it after the selected block. To move the selected
                  block with the keyboard, press M, then Space, the arrow keys and Space.
                </Trans>
              </p>
            </div>
          </>
        )}
        <Button
          data-add
          variant="outline"
          className="w-full"
          aria-expanded={adding}
          aria-haspopup="menu"
          disabled={locked}
          onClick={() => {
            setAdding(!adding)
            if (!adding)
              requestAnimationFrame(() => list.current?.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus())
          }}
        >
          <PlusIcon data-icon="inline-start" />
          <Trans>Add block</Trans>
        </Button>
      </div>
    </aside>
  )
}
