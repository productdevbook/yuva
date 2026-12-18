import { clsx } from "clsx"

interface Props {
  className?: string
}

export default function Cross(props: Props) {
  return (
    <svg
      className={clsx("pointer-events-none absolute z-[1] size-[11px] text-ink-faint", props.className)}
      viewBox="0 0 11 11"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M5.5 0v11M0 5.5h11" stroke="currentColor" strokeWidth="1"></path>
    </svg>
  )
}
