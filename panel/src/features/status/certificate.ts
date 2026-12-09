import type { StatusMonitor } from "@/lib/api"

const DAY = 86_400_000

export function certExpiring(m: StatusMonitor, now = Date.now()) {
  if (m.paused || !m.cert_expires_at) return undefined
  const warn = Math.max(m.http?.cert_warn_days ?? 0, 14) * DAY
  return Date.parse(m.cert_expires_at) - now < warn ? m.cert_expires_at : undefined
}
