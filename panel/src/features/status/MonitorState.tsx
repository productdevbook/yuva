import { Pill } from "@/components/Pill"
import { useStatusText } from "@/features/status/text"
import type { StatusMonitor } from "@/lib/api"

export const monitorState = (m: StatusMonitor) => (m.paused ? "paused" : m.state)

export function MonitorState({ monitor }: { monitor: StatusMonitor }) {
  const text = useStatusText()
  const state = monitorState(monitor)
  return <Pill tone={state === "up" ? "good" : state === "down" ? "bad" : "neutral"}>{text.monitorState[state]}</Pill>
}
