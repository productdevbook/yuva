import { useDraggable } from "@dnd-kit/core"
import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Choices } from "@/components/Choices"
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
  const [view, setView] = useState<"blocks" | "layers">("blocks")
  return (
    <aside
      aria-label={t`Blocks and layers`}
      className="flex w-52 shrink-0 flex-col gap-3 overflow-y-auto border-e p-3 lg:w-[260px]"
    >
      <Choices
        size="sm"
        label={t`Left panel`}
        value={view}
        options={[
          ["blocks", t`Blocks`],
          ["layers", t`Layers`],
        ]}
        onChange={setView}
      />
      {view === "layers" ? (
        <Layers />
      ) : (
        <>
          <LayoutNote />
          <div ref={list} role="group" aria-label={t`Blocks`} className="flex flex-col">
            {BLOCK_TYPES.map((type) => (
              <NewBlock key={type} type={type} onAdd={onAdd} />
            ))}
          </div>
          <p className="px-2.5 text-xs text-muted-foreground">
            <Trans>
              Drag a block onto the mail, or press Enter to add it after the selected block. To move the selected block
              with the keyboard, press M, then Space, the arrow keys and Space.
            </Trans>
          </p>
        </>
      )}
    </aside>
  )
}
