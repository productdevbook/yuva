import { Trans, useLingui } from "@lingui/react/macro"
import { EyeIcon } from "lucide-react"
import { Fragment } from "react"
import { Link } from "@hamur/adapter-react"

import { PersonAvatar } from "@/components/PersonAvatar"
import { ProductMark } from "@/components/ProductMark"
import { Side } from "@/components/Side"
import { attrValue } from "@/features/contact/entries"
import { usePersonName } from "@/features/contact/name"
import { mergeLink, type Pair } from "@/features/contact/pairs"
import type { Contact } from "@/lib/api"
import { productOf, useProducts } from "@/lib/products"

export function MergeResult({ keep, gone, prefer }: { keep: Contact; gone: Contact; prefer: Set<string> }) {
  const { t, i18n } = useLingui()
  const products = useProducts()
  const name = usePersonName()({ ...keep, name: (prefer.has("name") && gone.name) || keep.name || gone.name })
  const emails = [...new Set([...keep.emails, ...gone.emails])]
  const refused = new Set([...keep.undeliverable, ...gone.undeliverable].map((u) => u.email))
  const inboxes = [...keep.inboxes, ...gone.inboxes.filter((i) => !keep.inboxes.some((k) => k.id === i.id))]
  const attributes: Record<string, unknown> = { ...gone.attributes, ...keep.attributes }
  for (const key of prefer)
    if (key.startsWith("attributes.")) {
      const k = key.slice("attributes.".length)
      if (gone.attributes?.[k] !== undefined && gone.attributes[k] !== null) attributes[k] = gone.attributes[k]
    }
  const number = new Intl.NumberFormat(i18n.locale)
  const total = number.format((keep.activity?.conversations ?? 0) + (gone.activity?.conversations ?? 0))
  const open = number.format((keep.activity?.open_conversations ?? 0) + (gone.activity?.open_conversations ?? 0))
  const rows: [string, React.ReactNode][] = [
    ...(inboxes.length > 0
      ? [
          [
            t`Products`,
            <span key="p" className="flex flex-col gap-1">
              {inboxes.map((i) => (
                <span key={i.id} className="flex items-center gap-2">
                  <ProductMark inbox={productOf(products, i.id)?.inbox} size="sm" />
                  {i.name}
                </span>
              ))}
            </span>,
          ] as [string, React.ReactNode],
        ]
      : []),
    ...Object.entries(attributes)
      .slice(0, 6)
      .map(([k, v]): [string, string] => [k, attrValue(v)]),
    [
      t`Conversations`,
      <Fragment key="c">
        <Trans>
          {total} · {open} open
        </Trans>
      </Fragment>,
    ],
  ]
  return (
    <Side title={<Trans>Result</Trans>}>
      <div className="flex flex-col gap-3 rounded-lg bg-band p-3">
        <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <EyeIcon className="size-3.5" aria-hidden />
          <Trans>How {name} looks after merging</Trans>
        </p>
        <div className="flex flex-col gap-3 rounded-lg border bg-background p-3">
          <span className="flex items-center gap-2">
            <PersonAvatar name={name} size="sm" />
            <span className="truncate font-medium" dir="auto">
              {name}
            </span>
          </span>
          <ul className="flex flex-col gap-0.5">
            {emails.map((e) => (
              <li key={e} className={refused.has(e) ? "text-destructive" : undefined}>
                <span className="wrap-anywhere">{e}</span>
                {refused.has(e) && (
                  <>
                    {" · "}
                    <Trans>undeliverable</Trans>
                  </>
                )}
              </li>
            ))}
          </ul>
          <dl className="flex flex-col gap-1.5">
            {rows.map(([label, value]) => (
              <div key={label} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2">
                <dt className="truncate text-muted-foreground">{label}</dt>
                <dd className="wrap-anywhere">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </Side>
  )
}

export function NextDuplicates({ pairs }: { pairs: Pair[] }) {
  const { t } = useLingui()
  const name = (p: Pair["a"]) => p.name || p.email || t`Unnamed contact`
  if (pairs.length === 0) return null
  return (
    <Side
      title={
        <>
          <Trans>Next duplicates</Trans>
          <span className="ms-2 rounded-full bg-foreground/5 px-1.5 tabular-nums">{pairs.length}</span>
        </>
      }
    >
      <ul className="flex flex-col gap-1">
        {pairs.slice(0, 5).map((p) => (
          <li key={p.key}>
            <Link
              to={mergeLink(p.a, p.b)}
              className="-mx-2 flex min-h-10 items-center gap-2 rounded-md px-2 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PersonAvatar name={name(p.a)} size="sm" />
              <span className="min-w-0 flex-1 truncate font-medium">{name(p.a)}</span>
              {p.a.email && <span className="truncate text-xs text-muted-foreground">{p.a.email}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </Side>
  )
}
