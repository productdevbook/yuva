import type { ReactNode } from "react"
import * as art from "#app/site/art"
import type { Ctx } from "#app/site/ctx"
import Svg from "#app/site/Svg"

interface Props {
  ctx: Ctx
  band: string
  actions?: [ReactNode, ReactNode, ReactNode]
}

export default function Plans({ ctx, band, actions }: Props) {
  const { m, upper } = ctx
  const t = m.plans
  const plans = [
    [art.stampHosted, t.free, t.hosted, t.hostedP],
    [art.stampSelf, t.free, t.self, t.selfP],
    [art.stampCommercial, t.quote, t.commercial, t.commercialP],
  ] as const
  return (
    <div className="stamps">
      <Svg html={band} />
      {plans.map(([stamp, price, title, p], i) => (
        <div key={title} className="pz">
          <div className="pst">
            <Svg html={art.texts(stamp, [price, upper(title)])} />
          </div>
          <h2 className="h3">{title}</h2>
          <p>{p}</p>
          {actions?.[i]}
        </div>
      ))}
    </div>
  )
}
