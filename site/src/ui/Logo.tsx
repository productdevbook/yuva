import { useId } from "react"
import { iconBody } from "#app/lib/icon"

interface Props {
  size?: number
  className?: string
}

export default function Logo({ size = 28, className }: Props) {
  const id = `yi${useId()}`
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 1024 1024"
      aria-hidden="true"
      focusable="false"
      className={className}
      dangerouslySetInnerHTML={{ __html: iconBody(id, "squircle") }}
    />
  )
}
