import { useLingui } from "@lingui/react/macro"
import { useParams } from "react-router"

import { Facts } from "@/components/Facts"
import { DiscussionState } from "@/features/discussions/DiscussionState"
import { THREAD_KEYS } from "@/features/discussions/keys"
import { pageLabel, useAuthorName } from "@/features/discussions/text"
import { ThreadPage } from "@/features/discussions/ThreadPage"
import { useGo } from "@/features/public/useGo"
import type { Discussion } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"

function Aside({ d }: { d: Discussion }) {
  const { t, i18n } = useLingui()
  const nameOf = useAuthorName()
  const products = useProducts()
  const product = productOf(products, d.inbox_id ?? null)
  const number = new Intl.NumberFormat(i18n.locale)
  const rows: [string, React.ReactNode][] = []
  if (d.page)
    rows.push([
      t`Page`,
      <a key="page" href={d.page} target="_blank" rel="noreferrer" className="underline underline-offset-4">
        {pageLabel(d.page, d.page_title)}
      </a>,
    ])
  if (product && (products?.length ?? 0) > 1) rows.push([t`Product`, product.inbox.name])
  rows.push([t`From`, nameOf(d.author)], [t`Opened`, formatDateTime(d.created_at, i18n.locale)])
  if (d.votes > 0) rows.push([t`Votes`, number.format(d.votes)])
  return <Facts rows={rows} />
}

export function DiscussionPage() {
  const { t } = useLingui()
  const { discussionId = "" } = useParams()
  const { go } = useGo()
  return (
    <ThreadPage
      key={discussionId}
      id={discussionId}
      from={t`Docs`}
      onBack={() => go("/docs")}
      view={(d) =>
        d.page
          ? [
              {
                id: "thread-page",
                label: t`Open the page`,
                keys: THREAD_KEYS.page,
                run: () => void window.open(d.page, "_blank", "noopener,noreferrer"),
              },
            ]
          : []
      }
      buttons={(d) => <DiscussionState d={d} />}
      aside={(d) => <Aside d={d} />}
    />
  )
}
