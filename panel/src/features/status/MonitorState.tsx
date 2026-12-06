import { CircleCheckIcon, CirclePauseIcon, HourglassIcon, TriangleAlertIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { useStatusText } from "@/features/status/text"
import type { StatusMonitor } from "@/lib/api"

export const monitorState = (m: StatusMonitor) => (m.paused ? "paused" : m.state)

export function MonitorState({ monitor }: { monitor: StatusMonitor }) {
  const text = useStatusText()
  const state = monitorState(monitor)
  return (
    <Badge variant="outline">
      {state === "up" ? (
        <CircleCheckIcon className="text-good" />
      ) : state === "down" ? (
        <TriangleAlertIcon className="text-late" />
      ) : state === "paused" ? (
        <CirclePauseIcon />
      ) : (
        <HourglassIcon />
      )}
      {text.monitorState[state]}
    </Badge>
  )
}
