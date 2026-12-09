import { useEffect } from "react"

function setBadge(n: number) {
  if (!("setAppBadge" in navigator)) return
  void (n > 0 ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {})
}

export function useAppBadge(n: number) {
  useEffect(() => setBadge(n), [n])
  useEffect(() => () => setBadge(0), [])
}
