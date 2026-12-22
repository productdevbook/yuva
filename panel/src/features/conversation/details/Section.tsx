import { SettingsIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { cn } from "@/lib/utils"

type Edit = { label: string; icon?: React.ReactNode } & ({ onClick: () => void } | { to: string })

function EditButton({ edit }: { edit: Edit }) {
  const className =
    "-me-1 grid size-6 place-items-center rounded-md text-ink-quiet outline-none hover:bg-hover hover:text-ink focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-3.5"
  const icon = edit.icon ?? <SettingsIcon />
  if ("to" in edit)
    return (
      <Link to={edit.to} aria-label={edit.label} title={edit.label} className={className}>
        {icon}
      </Link>
    )
  return (
    <button type="button" onClick={edit.onClick} aria-label={edit.label} title={edit.label} className={className}>
      {icon}
    </button>
  )
}

export function Section({
  title,
  part,
  edit,
  className,
  children,
}: {
  title?: React.ReactNode
  part?: string
  edit?: Edit
  className?: string
  children: React.ReactNode
}) {
  return (
    <section
      data-part={part}
      tabIndex={part ? -1 : undefined}
      className={cn("flex flex-col gap-2 border-t p-4 text-sm outline-none first:border-t-0", className)}
    >
      {(title || edit) && (
        <div className="flex min-h-6 items-center justify-between gap-2">
          {title && <h3 className="text-sm font-semibold">{title}</h3>}
          {edit && <EditButton edit={edit} />}
        </div>
      )}
      {children}
    </section>
  )
}
