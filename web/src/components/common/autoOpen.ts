import { type NavigateOptions, useLocation } from "react-router"

export const autoOpen: NavigateOptions = { replace: true, state: { autoOpened: true } }

export function useAutoOpened() {
  const state = useLocation().state as { autoOpened?: boolean } | null
  return state?.autoOpened === true
}
