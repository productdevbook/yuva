import type {
  StatusMonitor,
  StatusMonitorFailureState,
  StatusMonitorHTTPMethod,
  StatusMonitorKind,
  StatusMonitorOnFailure,
} from "@/lib/api"

export type HeaderRow = { key: string; name: string; value: string; kept: boolean }

export type MonitorFields = {
  kind: StatusMonitorKind
  name: string
  componentId: string
  interval: number
  grace: number
  timeout: string
  url: string
  method: StatusMonitorHTTPMethod
  headers: HeaderRow[]
  body: string
  statusMin: string
  statusMax: string
  keyword: string
  follow: boolean
  certWarn: string
  host: string
  port: string
  failures: string
  recoveries: string
  failureState: StatusMonitorFailureState
  onFailure: StatusMonitorOnFailure
}

export const isOutside = (kind: StatusMonitorKind) => kind === "http" || kind === "tcp"

export const isBodyless = (method: StatusMonitorHTTPMethod) => ["GET", "HEAD", "OPTIONS"].includes(method)

export function monitorFields(edit: StatusMonitor | undefined, componentId: string): MonitorFields {
  const kind = edit?.kind ?? "http"
  const http = edit?.http
  return {
    kind,
    name: edit?.name ?? "",
    componentId: edit?.component_id ?? componentId,
    interval: edit?.interval ?? 0,
    grace: edit?.grace ?? 60,
    timeout: String(edit?.timeout ?? 10),
    url: http?.url ?? "",
    method: http?.method ?? "GET",
    headers: (http?.header_names ?? []).map((name) => ({ key: name, name, value: "", kept: true })),
    body: http?.body ?? "",
    statusMin: String(http?.expected_status_min ?? 200),
    statusMax: String(http?.expected_status_max ?? 299),
    keyword: http?.keyword ?? "",
    follow: http?.follow_redirects ?? false,
    certWarn: String(http?.cert_warn_days ?? 14),
    host: edit?.tcp?.host ?? "",
    port: edit?.tcp ? String(edit.tcp.port) : "",
    failures: edit ? String(edit.failure_threshold) : "",
    recoveries: edit ? String(edit.recovery_threshold) : "",
    failureState: edit?.failure_state ?? "major_outage",
    onFailure: edit?.on_failure ?? "draft",
  }
}

export const defaultThresholds = (kind: StatusMonitorKind) =>
  isOutside(kind) ? { failures: 3, recoveries: 2 } : { failures: 1, recoveries: 1 }

const inRange = (value: string, min: number, max: number) =>
  Number.isInteger(Number(value)) && Number(value) >= min && Number(value) <= max

export function monitorReady(f: MonitorFields) {
  if (!f.name.trim() || !f.componentId) return false
  if (![f.failures, f.recoveries].every((v) => !v || inRange(v, 1, 10))) return false
  if (isOutside(f.kind) && !inRange(f.timeout, 1, 30)) return false
  if (f.kind === "tcp") return !!f.host.trim() && inRange(f.port, 1, 65535)
  if (f.kind !== "http") return true
  return (
    !!f.url.trim() &&
    inRange(f.statusMin, 100, 599) &&
    inRange(f.statusMax, Number(f.statusMin), 599) &&
    inRange(f.certWarn, 0, 365)
  )
}

export function monitorBody(f: MonitorFields) {
  const defaults = defaultThresholds(f.kind)
  return {
    name: f.name.trim(),
    component_id: f.componentId,
    failure_state: f.failureState,
    on_failure: f.onFailure,
    failure_threshold: Number(f.failures) || defaults.failures,
    recovery_threshold: Number(f.recoveries) || defaults.recoveries,
    ...(f.kind === "heartbeat" ? { interval: f.interval || 300, grace: f.grace } : {}),
    ...(isOutside(f.kind) ? { timeout: Number(f.timeout), ...(f.interval ? { interval: f.interval } : {}) } : {}),
    ...(f.kind === "tcp" ? { tcp: { host: f.host.trim(), port: Number(f.port) } } : {}),
    ...(f.kind === "http"
      ? {
          http: {
            url: f.url.trim(),
            method: f.method,
            headers: f.headers
              .filter((h) => h.name.trim())
              .map((h) => (h.kept ? { name: h.name } : { name: h.name.trim(), value: h.value })),
            body: f.body,
            expected_status_min: Number(f.statusMin),
            expected_status_max: Number(f.statusMax),
            keyword: f.keyword,
            follow_redirects: f.follow,
            cert_warn_days: Number(f.certWarn),
          },
        }
      : {}),
  }
}
