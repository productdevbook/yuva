import { createContext, useContext } from "react"

import type { Block, Doc } from "@/features/designs/doc"
import type { EmailDesignIssue, EmailImage, EmailThemeColors } from "@/lib/api"

export type DropTarget = { container: string; index: number }

export type Designer = {
  doc: Doc
  original: Doc
  locale: string | null
  missing: Set<string>
  locked: boolean
  readOnly: boolean
  colors: EmailThemeColors
  images: Map<string, EmailImage>
  issues: Map<string, EmailDesignIssue[]>
  selected: string | null
  select: (id: string | null) => void
  setLocale: (tag: string | null) => void
  setText: (id: string, value: string) => void
  setDoc: (fn: (d: Doc) => Doc, key?: string) => void
  update: (id: string, patch: Partial<Block>, key?: string) => void
  remove: (id: string) => void
  duplicate: (id: string) => void
  nudge: (id: string, by: -1 | 1) => void
  openLibrary: (blockId: string) => void
}

export type Drag = { drop: DropTarget | null; dragging: boolean }

export const DesignerContext = createContext<Designer | null>(null)

export const DragContext = createContext<Drag>({ drop: null, dragging: false })

export function useDesigner() {
  const d = useContext(DesignerContext)
  if (!d) throw new Error("useDesigner outside the designer")
  return d
}

export function useDrag() {
  return useContext(DragContext)
}
