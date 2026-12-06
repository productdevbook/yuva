import { useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { ApiError } from "@/lib/api"

function searchField(error: unknown) {
  if (!(error instanceof ApiError) || error.status !== 400) return null
  if (error.field === "q" || error.field === "timezone") return error.field
  return /^(q|timezone) /.exec(error.detail ?? "")?.[1] ?? null
}

export function ListError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useLingui()
  if (!error) return null
  const field = searchField(error)
  const detail = error instanceof ApiError ? (error.detail ?? "") : ""
  return (
    <div className="p-3">
      {field ? (
        <ErrorAlert
          error={
            field === "timezone"
              ? t`This browser's time zone is not recognised, so dates in the search cannot be read.`
              : t`This search cannot be used: ${detail}`
          }
        />
      ) : (
        <ErrorAlert error={error} onRetry={onRetry} />
      )}
    </div>
  )
}
