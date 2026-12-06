import { createContext } from "react"

export const MenuAnchor = createContext<{
  anchor: React.RefObject<HTMLButtonElement | null>
  labelId: string
  byKeyboard: boolean
  onClose: () => void
} | null>(null)
