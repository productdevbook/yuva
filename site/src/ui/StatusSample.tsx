import { clsx } from "clsx"
import type { StatusSampleCopy } from "#app/copy/status"
import type { BarTone } from "#app/lib/statusBars"
import Cross from "#app/ui/Cross"
import StatusBars from "#app/ui/StatusBars"
import StatusChart from "#app/ui/StatusChart"

interface Props {
  t: StatusSampleCopy
  compact?: boolean
}

export default function StatusSample({ t, compact = false }: Props) {
  const rows: {
    name: string
    state: string
    tone: BarTone
    text: string
    uptime: string
    marks: Record<number, BarTone>
    off?: number
  }[] = [
    {
      name: "API",
      state: t.degraded,
      tone: "warn",
      text: "text-(--st-warn-text)",
      uptime: "99.97%",
      off: 4,
      marks: { 17: "warn", 41: "partial", 87: "warn", 88: "warn", 89: "warn" },
    },
    {
      name: t.website,
      state: t.ok,
      tone: "ok",
      text: "text-ink-soft",
      uptime: "100.00%",
      marks: { 33: "maint", 64: "warn" },
    },
    {
      name: t.email,
      state: t.ok,
      tone: "ok",
      text: "text-ink-soft",
      uptime: "100.00%",
      marks: { 5: "maint", 52: "warn", 78: "maint" },
    },
    {
      name: t.chat,
      state: t.partial,
      tone: "partial",
      text: "text-(--st-bad-text)",
      uptime: "99.80%",
      marks: { 29: "warn", 71: "bad", 89: "partial" },
    },
  ]
  const response = [
    2, 2, 3, 2, 2, 3, 3, 2, 2, 2, 4, 3, 2, 2, 3, 2, 5, 7, 8, 8, 7, 5, 3, 2, 2, 3, 2, 2, 2, 3, 4, 3, 2, 2, 2, 3, 2, 2, 3,
    3, 2, 2, 4, 6, 7, 8, 9, 8, 6, 4, 3, 2, 3, 2, 2, 2, 3, 2, 2, 3,
  ]
  const shown = compact ? rows.filter((_, i) => i !== 1) : rows
  return (
    <div className="status-palette relative border border-rule bg-paper text-start" role="img" aria-label={t.alt}>
      <Cross className="-start-[6px] -top-[6px]" />
      <Cross className="-end-[6px] -top-[6px]" />
      <Cross className="-start-[6px] -bottom-[6px]" />
      <Cross className="-end-[6px] -bottom-[6px]" />
      <div aria-hidden="true">
        {!compact && (
          <div className="flex items-center gap-2 border-b border-rule px-5 py-3 sm:px-6">
            <span className="text-sm font-semibold">Acme</span>
            <span className="font-mono text-[0.7rem] tracking-widest text-ink-soft uppercase">Status</span>
          </div>
        )}
        <div className={clsx("px-5 sm:px-6", compact ? "py-5" : "py-8 sm:py-10")}>
          <p className="flex items-center gap-2 font-mono text-[0.7rem] tracking-widest uppercase text-(--st-bad-text)">
            <span className="size-2 bg-(--st-partial)"></span>
            {t.partial}
          </p>
          <p
            className={clsx(
              "mt-2 leading-[1.05] font-semibold tracking-[-0.03em]",
              compact ? "text-2xl" : "text-3xl sm:text-5xl"
            )}
          >
            {t.state}
          </p>
          {!compact && <p className="mt-3 text-ink-soft">{t.line}</p>}
        </div>
        {!compact && (
          <div className="border-t border-rule px-5 py-5 sm:px-6">
            <p className="font-mono text-[0.7rem] tracking-widest text-(--st-bad-text) uppercase">
              {t.incident} · {t.identified}
            </p>
            <p className="mt-2 font-semibold">{t.incidentTitle} →</p>
          </div>
        )}
        <div className="border-t border-rule">
          <p className="px-5 py-3 font-mono text-[0.7rem] tracking-widest text-ink-soft uppercase sm:px-6">
            {compact ? "" : "01 — "}
            {t.components}
          </p>
          {shown.map((r) => (
            <div
              key={r.name}
              className="grid items-center gap-x-6 gap-y-2 border-t border-rule px-5 py-4 sm:grid-cols-[11rem_minmax(0,1fr)] sm:px-6"
            >
              <div className="flex items-baseline justify-between gap-3 sm:block">
                <p className="font-semibold">{r.name}</p>
                <p className={clsx("flex items-center gap-1.5 text-xs sm:mt-1", r.text)}>
                  <span className="size-1.5 shrink-0" style={{ background: `var(--st-${r.tone})` }}></span>
                  {r.state}
                </p>
              </div>
              <div className="min-w-0">
                <StatusBars marks={r.marks} off={r.off} />
                <p className="mt-1.5 flex justify-between font-mono text-[0.65rem] text-ink-soft">
                  <span>{t.days}</span>
                  <span>
                    {r.uptime} {t.uptime}
                  </span>
                </p>
              </div>
            </div>
          ))}
          {!compact && (
            <div className="border-t border-rule px-5 py-4 sm:px-6">
              <p className="mb-3 flex justify-between font-mono text-[0.65rem] text-ink-soft">
                <span>API</span>
                <span>184 ms</span>
              </p>
              <StatusChart rows={response} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
