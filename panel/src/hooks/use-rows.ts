import { useLingui } from "@lingui/react/macro"
import { useRouter } from "@hamur/adapter-react"

import { useListCursor } from "@/features/inbox/listCursor"
import { useSelection } from "@/hooks/use-selection"
import { usePageActions } from "@/lib/pageActions"
import { SHORTCUTS } from "@/lib/shortcuts"

const page = {
  get current() {
    return document.body
  },
}

export function useRows<T extends { id: string }>({
  title,
  rows,
  to,
  scope = "",
  selectable,
  active = true,
}: {
  title: string
  rows: T[]
  to: (row: T) => string
  scope?: string
  selectable?: (row: T) => boolean
  active?: boolean
}) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const open = (id: string) => {
    const row = rows.find((r) => r.id === id)
    if (row) void navigate(to(row))
  }
  const { cursorId, moveCursor, openCursor } = useListCursor(rows, null, open, active, page, true, true)
  const selection = useSelection(selectable ? rows.filter(selectable).map((r) => r.id) : [], scope)
  usePageActions(
    {
      title,
      actions: selectable
        ? [
            {
              id: "select-row",
              label: t`Select the row under the cursor`,
              keys: SHORTCUTS.select,
              run: () => {
                const row = rows.find((r) => r.id === cursorId)
                if (row && selectable(row)) selection.toggle(row.id)
              },
            },
          ]
        : [],
    },
    active
  )
  return {
    title,
    rows,
    to,
    selectable,
    cursorId,
    selection,
    onKey: (key: "ArrowDown" | "ArrowUp" | "Enter") =>
      key === "Enter" ? openCursor() : moveCursor(key === "ArrowDown" ? 1 : -1),
  }
}

export type Rows<T extends { id: string }> = ReturnType<typeof useRows<T>>
