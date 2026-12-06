import { useMemo } from "react"

import type { useAutosave } from "@/features/designs/designer/autosave"
import type { DesignState } from "@/features/designs/designer/history"
import { issuesOf, useRender } from "@/features/designs/designQueries"
import { versions } from "@/features/designs/versions"
import { useDebounced } from "@/hooks/use-debounced"
import type { EmailDesignIssue } from "@/lib/api"

export function useMailRender(
  { document, inbox_id }: DesignState,
  locale: string | null,
  previewing: boolean,
  dark: boolean
) {
  const input = useMemo(
    () => ({
      document,
      inbox_id,
      dark: (previewing && dark) || undefined,
      locale: locale ?? versions(document)[0],
    }),
    [document, inbox_id, previewing, dark, locale]
  )
  const settled = useDebounced(input, previewing ? 400 : 2000)
  const { data, error, isPlaceholderData, isFetching } = useRender(settled)
  return { data, error, old: isPlaceholderData, stale: settled !== input || isFetching }
}

export function useIssues(save: ReturnType<typeof useAutosave>, render: ReturnType<typeof useMailRender>) {
  const { errors, warnings } = save
  const { data, error, old } = render
  return useMemo(() => {
    const found = new Map<string, EmailDesignIssue>()
    for (const i of [...errors, ...issuesOf(error), ...(data && !old ? data.warnings : warnings)]) {
      const key = `${i.code}:${i.block_id}:${i.field}`
      if (i.code !== "translation_missing" && !found.has(key)) found.set(key, i)
    }
    return [...found.values()]
  }, [errors, warnings, data, error, old])
}
