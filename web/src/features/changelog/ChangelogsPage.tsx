import "@/features/changelog/i18n"
import { Trans, useLingui } from "@lingui/react/macro"
import { ArrowUpRightIcon, MoreHorizontalIcon, PlusIcon } from "lucide-react"
import { useState } from "react"
import { useNavigate } from "react-router"

import { productColor } from "@/components/common/productColor"
import { InboxMark } from "@/components/common"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { ToneChip } from "@/components/common/ToneChip"
import { CHANGELOG_KEYS, keyLabel } from "@/components/common/shortcuts"
import { ShortcutTip } from "@/components/shell/ShortcutTip"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { CreateChangelogDialog } from "@/features/changelog/CreateChangelogDialog"
import { PreviewDialog } from "@/features/changelog/PreviewDialog"
import { changelogLink, changelogOfInbox, useChangelogs, useUpdateChangelog } from "@/features/changelog/queries"
import { ErrorLine } from "@/features/changelog/text"
import { PlaceFrame } from "@/components/shell/PlaceFrame"
import { useLocaleName } from "@/features/help/text"
import { useProductInbox } from "@/lib/products"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Changelog, Inbox } from "@/lib/api"
import { useSession } from "@/lib/session"
import { isSupport, useInboxes } from "@/lib/workspace"

function ChangelogCard({ changelog, inbox }: { changelog: Changelog; inbox: Inbox }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { canManage } = useSession()
  const localeName = useLocaleName()
  const patch = useUpdateChangelog(changelog.id)
  const [preview, setPreview] = useState(false)
  const { entries: total, published, scheduled } = changelog.counts
  const name = changelog.name
  return (
    <>
      <ListRow
        to={changelogLink(changelog.id)}
        testId="changelog-card"
        icon={<InboxMark name={inbox.name} color={productColor(inbox)} className="size-4 text-nano" />}
        title={name}
        secondary={
          <>
            <span dir="ltr">{changelog.url.replace(/^https?:\/\//, "")}</span>
            {" · "}
            {changelog.locales.map((l) => localeName(l)).join(", ")}
          </>
        }
        labels={
          <ToneChip tone={changelog.published ? "ok" : "quiet"} testId="changelog-card-state">
            {changelog.published ? <Trans>Published</Trans> : <Trans>Unpublished</Trans>}
          </ToneChip>
        }
        meta={
          <span className="tabular-nums">
            <Trans>
              {published} of {total} entries published
            </Trans>
            {scheduled > 0 && (
              <>
                {" · "}
                <Trans>Scheduled: {scheduled}</Trans>
              </>
            )}
          </span>
        }
        action={
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="plain" size="icon-bar" aria-label={t`More for ${name}`} />}
              data-testid="changelog-card-menu"
            >
              <MoreHorizontalIcon aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => navigate(changelogLink(changelog.id))}>
                <Trans>Entries</Trans>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setPreview(true)}>
                <Trans>Preview</Trans>
              </DropdownMenuItem>
              {changelog.published && (
                <DropdownMenuItem onClick={() => window.open(changelog.url, "_blank", "noopener,noreferrer")}>
                  <Trans>View changelog</Trans>
                  <ArrowUpRightIcon aria-hidden className="ms-auto rtl:-scale-x-100" />
                </DropdownMenuItem>
              )}
              {canManage && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    disabled={patch.isPending}
                    onClick={() => patch.mutate({ published: !changelog.published })}
                    data-testid="changelog-card-publish"
                  >
                    {changelog.published ? <Trans>Unpublish</Trans> : <Trans>Publish</Trans>}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate(changelogLink(changelog.id, "settings"))}>
                    <Trans>Settings</Trans>
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />
      {patch.error ? (
        <li className="px-4 py-2 phone:px-3">
          <ErrorLine error={patch.error} />
        </li>
      ) : null}
      {preview && <PreviewDialog changelog={changelog} onClose={() => setPreview(false)} />}
    </>
  )
}

export function ChangelogsPage() {
  const navigate = useNavigate()
  const { canManage } = useSession()
  const inboxId = useProductInbox()
  const inboxQuery = useInboxes()
  const changelogs = useChangelogs()
  const [creating, setCreating] = useState<Inbox | null>(null)
  const inboxes = (inboxQuery.data ?? []).filter((i) => isSupport(i) && (!inboxId || i.id === inboxId))
  const missing = canManage ? inboxes.find((i) => !changelogOfInbox(changelogs.data, i.id)) : undefined
  const createKey = keyLabel(CHANGELOG_KEYS.create).join("")
  useHotkeys(missing ? { [CHANGELOG_KEYS.create]: () => setCreating(missing) } : {}, !creating)
  const { t } = useLingui()
  const dialog = creating && (
    <CreateChangelogDialog
      inboxId={creating.id}
      inboxName={creating.name}
      onClose={() => setCreating(null)}
      onCreated={(c) => {
        setCreating(null)
        navigate(changelogLink(c.id, "settings"))
      }}
    />
  )
  return (
    <PlaceFrame
      testId="changelogs-page"
      headTestId="changelog-head"
      crumbs={[{ label: t`Updates`, to: "/updates", testId: "top-back" }, { label: t`Changelogs` }]}
    >
      <ErrorLine error={changelogs.error} className="px-4 phone:px-3" />
      {changelogs.isPending || inboxQuery.isPending ? (
        <div aria-busy>
          <ListSkeleton rows={2} />
        </div>
      ) : (
        <ul className="m-0 flex list-none flex-col border-t border-hairline p-0" data-testid="list">
          {inboxes.map((inbox) => {
            const changelog = changelogOfInbox(changelogs.data, inbox.id)
            return changelog ? (
              <ChangelogCard key={inbox.id} changelog={changelog} inbox={inbox} />
            ) : (
              <ListRow
                key={inbox.id}
                testId="changelog-card-missing"
                icon={<InboxMark name={inbox.name} color={productColor(inbox)} className="size-4 text-nano" />}
                title={inbox.name}
                secondary={canManage ? undefined : <Trans>No changelog yet. Owners and admins create it.</Trans>}
                action={
                  canManage && (
                    <ShortcutTip label={t`Create changelog`} shortcut={createKey}>
                      <Button
                        variant="line"
                        size="bar"
                        onClick={() => setCreating(inbox)}
                        data-testid="create-changelog-open"
                      >
                        <PlusIcon aria-hidden />
                        <Trans>Create changelog</Trans>
                      </Button>
                    </ShortcutTip>
                  )
                }
              />
            )
          })}
        </ul>
      )}
      {dialog}
    </PlaceFrame>
  )
}
