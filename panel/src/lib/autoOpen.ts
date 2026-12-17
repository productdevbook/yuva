import { useRoute } from "@hamur/adapter-react"

export const autoOpen = { state: { autoOpened: true } }

type Opened = { path: string; state: Record<string, unknown> }

function isAutoOpened({ state }: Opened) {
  return state.autoOpened === true
}

export function useAutoOpened() {
  return isAutoOpened(useRoute())
}

export function chosenPath(opened: Opened) {
  const { path } = opened
  return isAutoOpened(opened) ? path.slice(0, path.lastIndexOf("/")) : path
}
