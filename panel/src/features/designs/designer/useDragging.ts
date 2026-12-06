import {
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragMoveEvent,
} from "@dnd-kit/core"
import { useLingui } from "@lingui/react/macro"
import { useState } from "react"

import type { Designer, DropTarget } from "@/features/designs/designer/context"
import { jumpBetweenBlocks } from "@/features/designs/designer/dragKeys"
import { canMove, children, moveBlock, resolveDrop, type BlockType } from "@/features/designs/doc"
import { useBlockNames } from "@/features/designs/text"
import { useLatest } from "@/hooks/use-latest"

type Moved = { kind: "new" | "block"; type: BlockType; id?: string }
type Over = { kind: "block" | "container"; container: string; index?: number; id?: string }

const smallestUnderPointer: CollisionDetection = (args) => {
  const { collisionRect } = args
  const pointerCoordinates = args.pointerCoordinates ?? {
    x: collisionRect.left + collisionRect.width / 2,
    y: collisionRect.top + collisionRect.height / 2,
  }
  const hits = pointerWithin({ ...args, pointerCoordinates })
  if (hits.length === 0) return rectIntersection(args)
  const area = (id: string | number) => {
    const r = args.droppableRects.get(id)
    return r ? r.width * r.height : Infinity
  }
  return hits.toSorted((a, b) => area(a.id) - area(b.id))
}

export function useDragging(d: Designer, add: (type: BlockType, at: DropTarget) => void) {
  const [drop, setDrop] = useState<DropTarget | null>(null)
  const [dragged, setDragged] = useState<BlockType | null>(null)
  const { t } = useLingui()
  const names = useBlockNames()
  const latest = useLatest(d)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
      coordinateGetter: jumpBetweenBlocks((moving, container) => canMove(latest.current.doc, moving, container)),
    })
  )
  const nameOf = (a: { data: { current?: unknown } }) => names[(a.data.current as Moved).type]
  const announcements: Announcements = {
    onDragStart: ({ active }) => {
      const name = nameOf(active)
      return t`Picked up ${name}.`
    },
    onDragOver: () => undefined,
    onDragEnd: ({ active }) => {
      const name = nameOf(active)
      return t`Dropped ${name}.`
    },
    onDragCancel: ({ active }) => {
      const name = nameOf(active)
      return t`Cancelled. ${name} stays where it was.`
    },
  }
  const targetOf = (e: DragMoveEvent) => {
    const moved = e.active.data.current as Moved | undefined
    const over = e.over?.data.current as Over | undefined
    if (!e.over || !moved || !over) return null
    if (over.kind === "container") {
      const index = children(d.doc, over.container).length
      return resolveDrop(d.doc, moved.type, { container: over.container, index }, moved.id)
    }
    if (moved.id === over.id) return null
    const pointer = e.activatorEvent && "clientY" in e.activatorEvent ? (e.activatorEvent as PointerEvent) : null
    const moving = e.active.rect.current.translated
    const y = pointer ? pointer.clientY + e.delta.y : moving ? moving.top + moving.height / 2 : 0
    const after = y > e.over.rect.top + e.over.rect.height / 2
    const index = (over.index ?? 0) + (after ? 1 : 0)
    return resolveDrop(d.doc, moved.type, { container: over.container, index }, moved.id)
  }
  const stop = () => {
    setDrop(null)
    setDragged(null)
  }
  return {
    drag: { drop, dragging: !!dragged },
    dragged,
    handlers: {
      sensors,
      accessibility: {
        announcements,
        screenReaderInstructions: {
          draggable: t`To pick up a block, press Space. Then use the up and down arrow keys to move it, Space to drop it and Escape to cancel.`,
        },
      },
      collisionDetection: smallestUnderPointer,
      onDragStart: (e: Pick<DragMoveEvent, "active">) => setDragged((e.active.data.current as Moved).type),
      onDragMove: (e: DragMoveEvent) => {
        const next = targetOf(e)
        setDrop((cur) => (cur?.container === next?.container && cur?.index === next?.index ? cur : next))
      },
      onDragCancel: stop,
      onDragEnd: (e: DragMoveEvent) => {
        const at = targetOf(e)
        const moved = e.active.data.current as Moved
        stop()
        if (!at) return
        if (!moved.id) return add(moved.type, at)
        const id = moved.id
        d.setDoc((doc) => moveBlock(doc, id, at.container, at.index))
        d.select(id)
      },
    },
  }
}
