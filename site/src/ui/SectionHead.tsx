import type { ReactNode } from "react"
import { clsx } from "clsx"

interface Props {
  children?: ReactNode
  title: string
  lead?: string
  id: string
  center?: boolean
}

export default function SectionHead({ title, lead, id, center = false, children }: Props) {
  return (
    <header className={clsx("max-w-2xl", center && "mx-auto text-center")}>
      <h2 id={id} className="text-[clamp(2rem,1.4rem+2vw,3rem)] leading-[1.08] font-semibold tracking-[-0.03em]">
        {title}
      </h2>
      {lead && <p className="mt-5 text-lg leading-relaxed text-pretty text-ink-soft">{lead}</p>}
      {children}
    </header>
  )
}
