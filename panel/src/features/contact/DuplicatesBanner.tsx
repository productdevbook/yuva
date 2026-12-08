import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { GitMergeIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import { usePersonName } from "@/features/contact/name"
import type { Pair } from "@/features/contact/pairs"

export function DuplicatesBanner({ pairs, to }: { pairs: Pair[]; to: string }) {
  const { i18n } = useLingui()
  const name = usePersonName()
  if (pairs.length === 0) return null
  const names = new Intl.ListFormat(i18n.locale, { type: "conjunction" }).format(
    [...new Set(pairs.map((p) => name(p.a)))].slice(0, 3)
  )
  const count = pairs.length
  return (
    <section className="overflow-hidden rounded-lg border border-warn/40 bg-warn/5 text-sm">
      <div className="flex gap-3 p-4">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-warn/15 text-warn">
          <GitMergeIcon className="size-4" aria-hidden />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-medium">
            <Plural
              value={count}
              one="# person looks like they are recorded twice"
              other="# people look like they are recorded twice"
            />
          </h2>
          <p className="text-muted-foreground">
            <Trans>
              {names} each have two entries. Merging brings their conversations, addresses and notes together in one
              person.
            </Trans>
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-warn/30 px-4 py-2.5">
        <p className="min-w-0 flex-1 text-muted-foreground">
          <Trans>
            Entries with the same name are shown side by side. Say “Not the same” and you are not asked again.
          </Trans>
        </p>
        <LinkButton variant="outline" size="sm" to={to}>
          <Trans>Review duplicates</Trans>
        </LinkButton>
      </div>
    </section>
  )
}
