import type { CSSProperties, ReactNode } from "react"
import { arrow } from "#app/site/art"
import Svg from "#app/site/Svg"

interface Props {
  href: string
  children: ReactNode
  style?: CSSProperties
}

export default function More({ href, children, style }: Props) {
  return (
    <a className="more" href={href} style={style}>
      {children} <Svg html={arrow} />
    </a>
  )
}
