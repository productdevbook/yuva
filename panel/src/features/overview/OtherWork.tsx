import { Trans } from "@lingui/react/macro"

import { LinkButton } from "@/components/LinkButton"
import type { Task } from "@/features/overview/Todo"
import { cn } from "@/lib/utils"

export function OtherWork({ tasks }: { tasks: Task[] }) {
  if (tasks.length === 0) return null
  return (
    <div className="flex flex-col max-sm:px-4">
      <h3 className="border-y bg-muted/30 px-4 py-1.5 text-xs text-muted-foreground max-sm:border-0 max-sm:bg-transparent max-sm:px-0 max-sm:pt-3 max-sm:text-base max-sm:font-semibold max-sm:text-foreground">
        <Trans>Other work</Trans>
        <span className="ms-2 font-normal text-muted-foreground tabular-nums sm:hidden">{tasks.length}</span>
      </h3>
      <ul className="max-sm:overflow-hidden max-sm:rounded-xl max-sm:border">
        {tasks.map((task) => (
          <li key={task.key} className="flex items-center gap-3 border-b px-4 py-3 last:border-b-0 max-sm:px-3">
            <span
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-full",
                task.late ? "bg-late/10 text-late" : "bg-primary/10 text-primary"
              )}
            >
              <task.icon aria-hidden className="size-4" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-medium" dir="auto">
                {task.title}
              </span>
              <span className="truncate text-sm text-muted-foreground">{task.text}</span>
            </span>
            <LinkButton to={task.to} variant="outline" className="shrink-0 max-sm:h-10">
              {task.action}
            </LinkButton>
          </li>
        ))}
      </ul>
    </div>
  )
}
