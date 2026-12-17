import type { ReactNode } from "react"
import { clsx } from "clsx"
import Cross from "#app/ui/Cross"

interface Props {
  children: ReactNode
  id?: string
  labelledby?: string
  tone?: "paper" | "deep" | "night"
  index?: string
  label?: string
  flush?: boolean
  headed?: boolean
  className?: string
}

export default function Stop({
  id,
  labelledby,
  tone = "paper",
  index,
  label,
  flush = false,
  headed = false,
  className,
  children,
}: Props) {
  const tones = {
    paper: "",
    deep: "bg-paper-deep",
    night: "bg-night",
  }
  const night =
    "text-ink [--ink:#fafafa] [--ink-soft:#a1a1aa] [--ink-faint:#8a8a93] [--rule:#27272a] [--rule-strong:#3f3f46] [--sheet:#131316] [--paper:#09090b] [--paper-deep:#0f0f12] [--brand:#ff8a5c] [--brand-wash:#2a140c]"
  return (
    <section
      id={id}
      aria-labelledby={labelledby}
      className={clsx(
        "relative scroll-mt-16 before:absolute before:-inset-x-[100vw] before:top-0 before:h-px before:bg-rule",
        tones[tone],
        className
      )}
    >
      <Cross className="-start-[6px] -top-[5px]" />
      <Cross className="-end-[6px] -top-[5px]" />
      <div className={clsx(tone === "night" && night)}>
        {(index || label) && (
          <div className="flex items-baseline gap-3 border-b border-rule px-5 py-3 sm:px-8">
            {index && (
              <span className="font-mono text-xs text-brand" aria-hidden="true">
                {index}
              </span>
            )}
            {label &&
              (headed ? (
                <h2 id={labelledby} className="text-sm font-medium">
                  {label}
                </h2>
              ) : (
                <p className="text-sm font-medium">{label}</p>
              ))}
          </div>
        )}
        <div className={clsx(!flush && "px-5 py-16 sm:px-8 lg:py-24")}>{children}</div>
      </div>
    </section>
  )
}
