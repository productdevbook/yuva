import { plus } from "#app/site/art"
import Svg from "#app/site/Svg"

interface Props {
  title: string
  items: [string, string][]
  className?: string
}

export default function Faq({ title, items, className }: Props) {
  return (
    <div className={className}>
      <h2 className="h2">{title}</h2>
      <div className="faq">
        {items.map(([q, a], i) => (
          <details key={q} open={i === 0}>
            <summary>
              {q}
              <Svg html={plus} />
            </summary>
            <p className="ans">{a}</p>
          </details>
        ))}
      </div>
    </div>
  )
}
