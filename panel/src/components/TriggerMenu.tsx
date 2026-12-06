import { useLingui } from "@lingui/react/macro"

import type { TriggerMenuState } from "@/hooks/use-trigger-menu"
import { cn } from "@/lib/utils"

export function TriggerMenu({ menu }: { menu: TriggerMenuState }) {
  const { t } = useLingui()
  const count = menu.items.length
  return (
    <>
      <span role="status" className="sr-only">
        {menu.open && t`${count} suggestions`}
      </span>
      {menu.open && (
        <div
          id={menu.id}
          role="listbox"
          aria-label={t`Suggestions`}
          className="absolute bottom-full left-0 z-50 mb-1 max-h-72 w-72 max-w-full overflow-y-auto rounded-lg bg-popover p-1 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10"
        >
          {menu.items.map((item) => (
            <div
              key={item.id}
              id={menu.optionId(item)}
              role="option"
              tabIndex={-1}
              aria-selected={item === menu.active}
              className={cn(
                "flex cursor-default flex-col rounded-md px-2 py-1.5 select-none",
                item === menu.active && "bg-accent text-accent-foreground"
              )}
              onPointerMove={() => menu.mark(item.id)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => menu.pick(item)}
            >
              <span className="truncate">{item.label}</span>
              {item.hint && <span className="truncate text-muted-foreground">{item.hint}</span>}
            </div>
          ))}
        </div>
      )}
    </>
  )
}
