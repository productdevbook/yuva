import { Plural, Trans } from "@lingui/react/macro"

import { ProductMark } from "@/components/ProductMark"
import type { Inbox } from "@/lib/api"

const SHOWN = 3

export function GrantProducts({ ids, inboxes }: { ids?: string[]; inboxes: Inbox[] }) {
  if (!ids) return null
  if (ids.length === 0)
    return (
      <span className="block text-late">
        <Trans>No products left, this app sees nothing.</Trans>
      </span>
    )
  const known = ids.flatMap((id) => inboxes.filter((i) => i.id === id))
  const rest = ids.length - Math.min(SHOWN, known.length)
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-foreground">
      <Trans>Only:</Trans>
      {known.slice(0, SHOWN).map((i) => (
        <span key={i.id} className="flex items-center gap-1">
          <ProductMark inbox={i} size="xs" />
          {i.name}
        </span>
      ))}
      {rest > 0 && (
        <span className="text-muted-foreground">
          {known.length > 0 ? (
            <Plural value={rest} one="and # more" other="and # more" />
          ) : (
            <Plural value={rest} one="# product" other="# products" />
          )}
        </span>
      )}
    </span>
  )
}
