import type { Migration, MigrationPreset } from "@/lib/api"

export const STEPS = ["source", "connect", "choose", "map", "review", "copy", "switch", "done"] as const
export type StepKey = (typeof STEPS)[number]

export const SETUP_STEPS = ["source", "connect", "choose", "map", "review"] as const

const EARLY = ["draft", "connected", "scanning", "ready"]

export function isFile(m?: Migration, preset?: MigrationPreset) {
  return (m?.source ?? preset?.source) === "file"
}

export function isEarly(m: Migration) {
  return EARLY.includes(m.state)
}

export function isConnected(m: Migration) {
  return !!m.credentials && isEarly(m) && m.state !== "draft"
}

export function needsReconnect(m: Migration) {
  return m.state === "needs_attention" && (m.actions.includes("set_credentials") || m.actions.includes("sign_in"))
}

export function currentStep(m: Migration): StepKey {
  switch (m.state) {
    case "draft":
      return "connect"
    case "connected":
      return "choose"
    case "scanning":
      return m.estimate ? "review" : "choose"
    case "ready":
      return m.channel_id ? "review" : "map"
    case "copying":
    case "paused":
      return "copy"
    case "needs_attention":
      return m.started_at ? "copy" : "connect"
    case "syncing":
      return "switch"
    default:
      return "done"
  }
}

export function reachable(step: StepKey, m: Migration) {
  if (step === "switch" && isFile(m)) return false
  if (
    step === "connect" &&
    (m.actions.includes("set_credentials") || m.actions.includes("upload") || m.actions.includes("sign_in"))
  )
    return true
  if (!isEarly(m)) return step === currentStep(m)
  if (step === "source") return m.state === "draft"
  if (step === "connect") return true
  if (step === "choose" || step === "map") return m.state !== "draft"
  return step === currentStep(m)
}

export function isWaiting(m: Migration) {
  return !!m.waiting_until && (m.state === "copying" || m.state === "syncing" || m.state === "scanning")
}
