import { Trans, useLingui } from "@lingui/react/macro"
import { CircleCheckIcon, EyeOffIcon, PlusIcon } from "lucide-react"
import { useState } from "react"
import { useRoute } from "@hamur/adapter-react"

import { PublicNav } from "@/features/public/PublicNav"
import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { Page } from "@/components/Page"
import { RowSkeletons } from "@/components/RowSkeletons"
import { RowTable, type RowColumn } from "@/components/RowTable"
import { ScopeChip } from "@/components/ScopeChip"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useQueryString } from "@/hooks/use-query"
import { useRows } from "@/hooks/use-rows"
import type { Inbox } from "@/lib/api"
import { usePageActions } from "@/lib/pageActions"

export function PublishedBadge({ published }: { published: boolean }) {
  return (
    <Badge variant="outline">
      {published ? <CircleCheckIcon className="text-good" /> : <EyeOffIcon />}
      {published ? <Trans>Published</Trans> : <Trans>Not published</Trans>}
    </Badge>
  )
}

export function PageList<T extends { id: string; inbox_id: string; name: string; published: boolean }>({
  title,
  icon,
  text,
  create,
  query,
  pages,
  missing,
  columns = [],
  dialog,
}: {
  title: string
  icon: React.ReactNode
  text: React.ReactNode
  create: string
  query: { isPending: boolean; error: unknown; refetch: () => unknown }
  pages: T[]
  missing: Inbox[]
  columns?: RowColumn<T>[]
  dialog: (inboxes: Inbox[], onClose: () => void) => React.ReactNode
}) {
  const { t } = useLingui()
  const { path: pathname } = useRoute()
  const search = useQueryString()
  const [creating, setCreating] = useState(false)
  const list = useRows({
    title,
    rows: pages,
    active: pages.length > 0,
    to: (p) => {
      const next = new URLSearchParams(search)
      next.set("product", p.inbox_id)
      return `${pathname}?${next}`
    },
  })
  const may = missing.length > 0
  usePageActions({
    title,
    actions: may ? [{ id: "public-create", label: create, keys: "c", run: () => setCreating(true) }] : [],
  })
  const button = may && (
    <Button
      variant={pages.length > 0 ? "outline" : "default"}
      title={`${create} (c)`}
      onClick={() => setCreating(true)}
    >
      <PlusIcon data-icon="inline-start" />
      {create}
    </Button>
  )
  return (
    <Page title={t`Public pages`} tabs={<PublicNav />} actions={pages.length > 0 && button}>
      {pages.length === 0 && <ScopeChip />}
      {query.isPending ? (
        <RowSkeletons />
      ) : query.error ? (
        <ListError error={query.error} onRetry={() => void query.refetch()} />
      ) : pages.length === 0 ? (
        <EmptyPage
          icon={icon}
          title={title}
          text={may ? text : <Trans>There is no page here yet. Owners and admins create it.</Trans>}
          action={button}
        />
      ) : (
        <RowTable
          list={list}
          head={t`Product`}
          name={(p) => p.name}
          inboxOf={(p) => p.inbox_id}
          columns={[
            ...columns,
            { key: "state", head: t`Status`, text: true, cell: (p) => <PublishedBadge published={p.published} /> },
          ]}
        />
      )}
      {creating && dialog(missing, () => setCreating(false))}
    </Page>
  )
}
