import { type Location, type NavigateOptions, useLocation } from "react-router"

export const autoOpen: NavigateOptions = { replace: true, state: { autoOpened: true } }

function isAutoOpened({ state }: Location) {
  return (state as { autoOpened?: boolean } | null)?.autoOpened === true
}

export function useAutoOpened() {
  return isAutoOpened(useLocation())
}

export function chosenPath(location: Location) {
  const { pathname } = location
  return isAutoOpened(location) ? pathname.slice(0, pathname.lastIndexOf("/")) : pathname
}
