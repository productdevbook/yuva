import { clsx } from "clsx"
import Logo from "#app/ui/Logo"

interface Props {
  title: string
  size?: "lg" | "sm"
  className?: string
}

export default function PostCover({ title, size = "lg", className }: Props) {
  return (
    <div
      className={clsx(
        "flex aspect-[1200/630] flex-col justify-between overflow-hidden bg-[radial-gradient(120%_120%_at_100%_0%,#3a1a10,#09090b_62%)] text-white",
        size === "lg" ? "p-7 sm:p-10" : "p-5",
        className
      )}
      aria-hidden="true"
    >
      <p className="flex items-center gap-2 text-sm">
        <Logo size={size === "lg" ? 26 : 20} />
        <span className="font-semibold">Yuva</span>
        <span className="text-white/45">/ Blog</span>
      </p>
      <p
        className={clsx(
          "max-w-[20ch] font-semibold tracking-[-0.03em] text-balance",
          size === "lg" ? "text-[clamp(1.6rem,1rem+2.6vw,3rem)] leading-[1.05]" : "text-xl leading-tight"
        )}
      >
        {title}
      </p>
    </div>
  )
}
