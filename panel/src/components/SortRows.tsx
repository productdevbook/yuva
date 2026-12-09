import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core"
import { useLingui } from "@lingui/react/macro"
import { GripVerticalIcon } from "lucide-react"

import { IconButton } from "@/components/IconButton"
import { cn } from "@/lib/utils"

export function moveId(ids: string[], id: string, to: number) {
  const from = ids.indexOf(id)
  if (from < 0 || to < 0 || to >= ids.length || from === to) return ids
  const next = ids.filter((x) => x !== id)
  next.splice(to, 0, id)
  return next
}

export function SortRows({
  ids,
  onOrder,
  children,
}: {
  ids: string[]
  onOrder: (ids: string[]) => void
  children: React.ReactNode
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  return (
    <DndContext
      sensors={sensors}
      onDragEnd={({ active, over }) => {
        if (!over || active.id === over.id) return
        const next = moveId(ids, String(active.id), ids.indexOf(String(over.id)))
        if (next !== ids) onOrder(next)
      }}
    >
      {children}
    </DndContext>
  )
}

export function SortRow({
  id,
  ids,
  name,
  onOrder,
  disabled,
  children,
}: {
  id: string
  ids: string[]
  name: string
  onOrder: (ids: string[]) => void
  disabled?: boolean
  children: (handle: React.ReactNode) => React.ReactNode
}) {
  const { t } = useLingui()
  const { setNodeRef: setDrag, listeners, attributes, isDragging } = useDraggable({ id, disabled })
  const { setNodeRef: setDrop, isOver } = useDroppable({ id })
  const handle = (
    <IconButton
      ref={setDrag}
      label={t`Move ${name}. Drag, or press Alt with the arrow keys.`}
      disabled={disabled}
      className="size-6 shrink-0 cursor-grab touch-none text-muted-foreground"
      {...attributes}
      {...listeners}
      onKeyDown={(e) => {
        if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return
        e.preventDefault()
        const at = ids.indexOf(id)
        const next = moveId(ids, id, at + (e.key === "ArrowUp" ? -1 : 1))
        if (next !== ids) onOrder(next)
      }}
    >
      <GripVerticalIcon />
    </IconButton>
  )
  return (
    <div ref={setDrop} className={cn("border-t first:border-t-0", isOver && "bg-muted", isDragging && "opacity-50")}>
      {children(handle)}
    </div>
  )
}
