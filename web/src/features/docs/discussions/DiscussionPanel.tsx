import { useLingui } from "@lingui/react/macro"
import { ExternalLinkIcon } from "lucide-react"

import { Dot } from "@/components/common"
import { useAuthorName } from "@/components/common/DiscussionAuthor"
import { PropertiesPanel, PropertyGroup, PropertyRow } from "@/components/common/PropertiesPanel"
import { formatDateTime } from "@/components/common/text"
import { pageLabel } from "@/features/docs/PageContext"
import { ThreadTags } from "@/features/docs/discussions/parts"
import { useDiscussion } from "@/features/docs/discussions/queries"
import { useInboxes } from "@/lib/workspace"

export function DiscussionPanel({ id }: { id: string }) {
  const { t, i18n } = useLingui()
  const d = useDiscussion(id).data?.discussion
  const inbox = (useInboxes().data ?? []).find((i) => i.id === d?.inbox_id)
  const authorName = useAuthorName()
  if (!d) return null
  const fmt = new Intl.NumberFormat(i18n.locale)
  return (
    <PropertiesPanel label={t`Details`} look="ruled" docked={false} className="max-panes:hidden">
      <PropertyGroup title={t`Discussion`} testId="discussion-info">
        <PropertyRow label={t`Status`}>
          <ThreadTags d={d} />
        </PropertyRow>
        {inbox && (
          <PropertyRow
            label={t`Product`}
            value={inbox.name}
            icon={<Dot color={inbox.branding.color} className="size-1.75 rounded-xs" />}
          />
        )}
        {d.page && (
          <PropertyRow
            label={t`Page`}
            title={d.page}
            value={
              <a
                href={d.page}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-w-0 items-center gap-1 underline-offset-4 hover:underline"
                dir="ltr"
              >
                <span className="truncate">{pageLabel(d.page, d.page_title)}</span>
                <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0 text-faint" />
              </a>
            }
          />
        )}
        <PropertyRow label={t`From`} value={authorName(d.author)} />
        <PropertyRow label={t`Opened`} value={formatDateTime(d.created_at, i18n.locale)} />
        <PropertyRow label={t`Replies`} value={fmt.format(d.reply_count)} />
        <PropertyRow label={t`Votes`} value={fmt.format(d.votes)} />
      </PropertyGroup>
    </PropertiesPanel>
  )
}
