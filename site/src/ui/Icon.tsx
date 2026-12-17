import { clsx } from "clsx"
import { paths, type IconName } from "#app/lib/icons"

interface Props {
  name: IconName
  className?: string
}

export default function Icon(props: Props) {
  return (
    <svg
      className={clsx("size-5", props.className)}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[props.name]}></path>
    </svg>
  )
}
