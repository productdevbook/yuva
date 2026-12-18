import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ChevronUpIcon } from "lucide-react"
import { useRoute } from "@hamur/adapter-react"

import { PersonAvatar } from "@/components/PersonAvatar"
import { ProductMark } from "@/components/ProductMark"
import { Side } from "@/components/Side"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { ArticleSide } from "@/features/discussions/ArticleSide"
import { AssigneeSide } from "@/features/discussions/AssigneeSide"
import { DiscussionState } from "@/features/discussions/DiscussionState"
import { THREAD_KEYS } from "@/features/discussions/keys"
import { useUpdateDiscussion } from "@/features/discussions/queries"
import { pageLabel, useAuthorName } from "@/features/discussions/text"
import { ThreadPage } from "@/features/discussions/ThreadPage"
import { host } from "@/features/public/kinds"
import { OpenButton } from "@/features/public/OpenButton"
import { useGo } from "@/features/public/useGo"
import type { Discussion } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"

function Aside({ d }: { d: Discussion }) {
  const { t } = useLingui()
  const nameOf = useAuthorName()
  const update = useUpdateDiscussion(d.id)
  const product = productOf(useProducts(), d.inbox_id ?? null)
  const name = nameOf(d.author)
  return (
    <>
      {d.page && (
        <Side title={<Trans>Page</Trans>}>
          <span className="font-medium" dir="auto">
            {pageLabel(d.page, d.page_title)}
          </span>
          <a
            href={d.page}
            target="_blank"
            rel="noreferrer"
            dir="ltr"
            className="text-xs wrap-anywhere text-muted-foreground hover:underline"
          >
            {host(d.page)}
          </a>
        </Side>
      )}
      {product && (
        <Side title={<Trans>Product</Trans>}>
          <span className="flex items-center gap-2">
            <ProductMark inbox={product.inbox} size="sm" />
            {product.inbox.name}
          </span>
        </Side>
      )}
      <Side title={<Trans>Asked by</Trans>}>
        <span className="flex items-center gap-2">
          <PersonAvatar name={name} size="sm" />
          <span className="flex flex-col">
            {name}
            <span className="text-xs text-muted-foreground">
              {d.author.kind === "member" ? <Trans>Team</Trans> : <Trans>Reader</Trans>}
            </span>
          </span>
        </span>
      </Side>
      <Side title={<Trans>Status</Trans>}>
        <span className="flex items-center justify-between gap-3">
          <Label htmlFor="thread-locked" className="font-normal">
            <Trans>Closed to new replies</Trans>
          </Label>
          <Switch
            id="thread-locked"
            checked={d.locked}
            disabled={update.isPending}
            onCheckedChange={(locked) => update.mutate({ locked })}
          />
        </span>
        <p className="text-xs text-muted-foreground">
          <Trans>You can still reply in a locked thread.</Trans>
        </p>
      </Side>
      <ArticleSide d={d} />
      <AssigneeSide d={d} />
      <Side title={<Trans>Votes</Trans>}>
        <span className="flex items-center gap-2">
          <span className="flex h-7 items-center gap-1 rounded-md border px-2 text-xs tabular-nums">
            <ChevronUpIcon aria-hidden className="size-3.5" />
            {d.votes}
          </span>
          <span className="text-muted-foreground">{t`readers voted for this question`}</span>
        </span>
      </Side>
    </>
  )
}

export function DiscussionPage() {
  const { t, i18n } = useLingui()
  const { discussionId } = useRoute("docs-discussions-discussionId").params
  const { go } = useGo()
  const nameOf = useAuthorName()
  return (
    <ThreadPage
      key={discussionId}
      id={discussionId}
      from={t`Docs`}
      place="/docs"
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
      badges={(d) => <DiscussionState d={d} />}
      meta={(d) => {
        const name = nameOf(d.author)
        const date = formatDate(d.created_at, i18n.locale)
        const page = pageLabel(d.page, d.page_title)
        return (
          <>
            <span>
              <Trans>
                <span className="font-medium text-foreground">{name}</span> asked on {date}, on {page}
              </Trans>
            </span>
            <span>
              <Plural value={d.reply_count} one="# reply" other="# replies" />
            </span>
            <span>
              <Plural value={d.votes} one="# vote" other="# votes" />
            </span>
          </>
        )
      }}
      buttons={(d) =>
        d.page && (
          <OpenButton href={d.page} className="max-sm:hidden">
            <Trans>Open the page</Trans>
          </OpenButton>
        )
      }
      aside={(d) => <Aside d={d} />}
    />
  )
}
