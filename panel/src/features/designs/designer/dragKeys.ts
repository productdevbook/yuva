import { KeyboardCode, type KeyboardCoordinateGetter } from "@dnd-kit/core"

type Landing = { container: string; id?: string }

export function jumpBetweenBlocks(canLand: (moving: string, container: string) => boolean): KeyboardCoordinateGetter {
  return (event, { active, context, currentCoordinates }) => {
    const dir = event.code === KeyboardCode.Down ? 1 : event.code === KeyboardCode.Up ? -1 : 0
    const { collisionRect, droppableRects, droppableContainers } = context
    if (!dir || !active || !collisionRect) return undefined
    event.preventDefault()
    const centre = collisionRect.top + collisionRect.height / 2
    let best: number | null = null
    for (const c of droppableContainers.getEnabled()) {
      const to = c.data.current as Landing | undefined
      const rect = droppableRects.get(c.id)
      if (!to || !rect || to.id === active || !canLand(String(active), to.container)) continue
      const mid = rect.top + rect.height / 2
      if ((mid - centre) * dir <= 3) continue
      if (best === null || Math.abs(mid - centre) < Math.abs(best - centre)) best = mid
    }
    if (best === null) return undefined
    return { x: currentCoordinates.x, y: best + dir * 2 - collisionRect.height / 2 }
  }
}
