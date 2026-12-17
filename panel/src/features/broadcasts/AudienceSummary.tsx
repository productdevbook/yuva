import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { TriangleAlertIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { useExcludedNames } from "@/features/broadcasts/audience"
import { listLink } from "@/features/broadcasts/listQueries"
import { useNumber } from "@/features/broadcasts/numbers"
import { useScoped } from "@/features/broadcasts/useScoped"
import type { BroadcastAudienceCount, BroadcastAudienceExcluded } from "@/lib/api"
import { useLanguageName } from "@/lib/format"

type Reason = keyof BroadcastAudienceExcluded

export function AudienceSummary({
  count,
  loading,
  stale,
  error,
  listNames,
}: {
  count: BroadcastAudienceCount | undefined
  loading: boolean
  stale: boolean
  error: unknown
  listNames: Map<string, string>
}) {
  const { t } = useLingui()
  const num = useNumber()
  const at = useScoped()
  const names = useExcludedNames()
  const language = useLanguageName()
  if (!count && loading) return <Skeleton className="h-28 w-full" />
  if (!count && error) return <ErrorAlert error={error} />
  if (!count)
    return (
      <p className="text-sm text-muted-foreground">
        <Trans>Pick at least one list to see who gets the mail.</Trans>
      </p>
    )
  const reasons = Object.keys(names) as Reason[]
  const people = reasons.filter((k) => k !== "duplicate").reduce((n, k) => n + count.excluded[k], 0)
  const left = num(people)
  const total = num(count.recipients + people)
  const missing = Object.entries(count.missing_merge_fields).filter(([, n]) => n > 0)
  const byLocale = count.by_locale ?? []
  return (
    <div className="flex flex-col gap-4 rounded-lg border p-4">
      <p className="flex items-baseline gap-2" aria-live="polite">
        <span className="text-2xl font-medium tabular-nums">{num(count.recipients)}</span>
        <span className="text-sm text-muted-foreground">
          <Plural value={count.recipients} one="recipient" other="recipients" />
        </span>
        {stale && <Spinner aria-label={t`Updating`} />}
      </p>
      {count.by_list.length > 1 && (
        <ul className="flex flex-col gap-1 text-sm">
          {count.by_list.map((l) => (
            <li key={l.list_id} className="flex justify-between gap-4">
              <Link to={at(listLink(l.list_id))} className="truncate underline-offset-4 hover:underline">
                {listNames.get(l.list_id) ?? "…"}
              </Link>
              <span className="tabular-nums">{num(l.recipients)}</span>
            </li>
          ))}
        </ul>
      )}
      {byLocale.length > 0 && (
        <ul className="flex flex-col gap-1 border-t pt-3 text-sm">
          {byLocale.map((l) => (
            <li key={l.locale} className="flex flex-col">
              <span className="flex justify-between gap-4">
                <span>{language(l.locale)}</span>
                <span className="tabular-nums">{num(l.recipients)}</span>
              </span>
              {l.fallback > 0 && (
                <span className="text-muted-foreground">
                  <Plural
                    value={l.fallback}
                    one="# of them gets it because their language has no version"
                    other="# of them get it because their language has no version"
                  />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-2 border-t pt-3">
        <span className="text-sm">
          <Trans>
            Left out: {left} of {total} people on the lists
          </Trans>
        </span>
        {reasons.some((k) => count.excluded[k] > 0) && (
          <Facts
            end
            rows={reasons.filter((k) => count.excluded[k] > 0).map((k) => [names[k], num(count.excluded[k])])}
          />
        )}
      </div>
      {missing.length > 0 && (
        <Alert>
          <TriangleAlertIcon className="text-warn" />
          <AlertDescription>
            <p>
              <Trans>These merge fields have no fallback and would be empty for some recipients:</Trans>
            </p>
            <ul>
              {missing.map(([field, n]) => (
                <li key={field}>
                  <code dir="ltr">{field}</code> <Plural value={n} one="# person" other="# people" />
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
    </div>
  )
}
