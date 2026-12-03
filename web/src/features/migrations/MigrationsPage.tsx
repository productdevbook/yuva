import { Trans, useLingui } from "@lingui/react/macro"
import { BookOpenIcon, CheckIcon, InboxIcon, MailIcon, MoreHorizontalIcon, PlusIcon, XIcon } from "lucide-react"
import { Link, Navigate, useNavigate, useSearchParams } from "react-router"

import { ErrorLine, Notice, TopPortal, useConfirm } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { ListRow } from "@/components/common/ListRow"
import { formatDate, formatDateTime, formatShort, useErrorText } from "@/components/common/text"
import { ViewTabs } from "@/components/shell/ViewTabs"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useNumber } from "@/features/broadcasts/BroadcastParts"
import { isWaiting, MigrationStateTag, useMigrationConfirms, useStateAnnouncement } from "@/features/migrations/parts"
import { useDeleteMigration, useMigrations, useMigrationStep, usePresets } from "@/features/migrations/queries"
import { guideUrl, isHelpdesk } from "@/features/migrations/text"
import { useInboxFilter } from "@/features/inbox/inboxFilter"
import { GeneralHeader } from "@/features/settings/GeneralTabs"
import type { Migration } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useInboxes, useMemberMap } from "@/lib/workspace"

const FINISHED_STATES = ["completed", "cancelled", "removed"]

type Show = "active" | "finished"

export function MigrationsPage() {
  const { t } = useLingui()
  const { canManage } = useSession()
  const navigate = useNavigate()
  const list = useMigrations()
  const [filter] = useInboxFilter()
  const [params] = useSearchParams()
  const show: Show | "" =
    params.get("show") === "active" || params.get("show") === "finished" ? (params.get("show") as Show) : ""
  const all = (list.data?.pages.flatMap((p) => p.items) ?? []).filter((m) => !filter || m.inbox_id === filter)
  const finished = (m: Migration) => FINISHED_STATES.includes(m.state)
  const items = all.filter((m) => !show || (show === "finished") === finished(m))
  const announcement = useStateAnnouncement(all)
  if (!canManage) return <Navigate to="/settings/profile" replace />
  const start = () => navigate(filter ? `/migrations/new?inbox=${filter}` : "/migrations/new")
  return (
    <>
      <GeneralHeader current="migrations" plain />
      <TopPortal>
        <Button size="bar" variant="ink" onClick={start} data-testid="migration-new">
          <PlusIcon />
          <Trans>New import</Trans>
        </Button>
      </TopPortal>
      <p className="m-0 text-small text-muted-foreground">
        <Trans>
          Bring the history of a mailbox or help desk you answer from today, then switch its mail over. Yuva only reads
          the source; nothing there is changed.
        </Trans>
      </p>
      {announcement}
      {params.get("result") === "expired" && (
        <Notice tone="danger" icon={XIcon} role="alert" data-testid="migration-sign-in-result">
          <p className="font-medium">
            <Trans>The sign-in expired</Trans>
          </p>
          <p>
            <Trans>
              A sign-in must come back within 10 minutes and works once. Open the migration and sign in again.
            </Trans>
          </p>
        </Notice>
      )}
      {params.get("result") === "admin_consented" && (
        <Notice icon={CheckIcon} role="status" data-testid="migration-admin-consented">
          <p className="font-medium text-foreground">
            <Trans>Consent granted</Trans>
          </p>
          <p>
            <Trans>
              Yuva may now read your organization's mailboxes over IMAP, each once its owner signs in. Whoever started
              the migration can open it and sign in with Microsoft again.
            </Trans>
          </p>
        </Notice>
      )}
      <div className="min-w-0 border-b border-hairline" data-testid="migrations-list">
        <ViewTabs
          label={t`Show`}
          current={show || "all"}
          tabs={[
            {
              key: "all",
              label: t`All imports`,
              to: { search: "" },
              count: all.length,
              testId: "migrations-show-all",
            },
            {
              key: "active",
              label: t`Active`,
              to: { search: "?show=active" },
              count: all.filter((m) => !finished(m)).length,
              testId: "migrations-show-active",
            },
            {
              key: "finished",
              label: t`Finished`,
              to: { search: "?show=finished" },
              count: all.filter(finished).length,
              testId: "migrations-show-finished",
            },
          ]}
        />
        {list.isPending ? (
          <ListSkeleton rows={3} />
        ) : all.length === 0 && !list.error ? (
          <Empty />
        ) : items.length === 0 && !list.error ? (
          <EmptyView title={<Trans>No imports match this filter.</Trans>} testId="migrations-none" />
        ) : (
          <ul className="m-0 flex list-none flex-col p-0 [&>li:last-child]:border-b-0">
            {items.map((m) => (
              <MigrationRow key={m.id} m={m} />
            ))}
          </ul>
        )}
        <ErrorLine error={list.error} className="py-3" />
        {list.hasNextPage && (
          <div className="border-t border-hairline px-3 py-2">
            <Button variant="plain" size="bar" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}>
              <Trans>Show more</Trans>
            </Button>
          </div>
        )}
      </div>
    </>
  )
}

function Empty() {
  return (
    <EmptyView
      testId="migrations-empty"
      title={<Trans>No imports yet.</Trans>}
      text={
        <Trans>
          Moving from Gmail, Google Workspace, Yandex, iCloud, Zoho, Yahoo, Fastmail, GMX, any IMAP server or another
          help desk? Yuva copies the history into an inbox, newest first, while your team keeps working.
        </Trans>
      }
      action={
        <Button
          variant="plain"
          size="bar"
          render={<a href={guideUrl("migrate")} target="_blank" rel="noreferrer" />}
          data-testid="migrations-guide"
        >
          <BookOpenIcon />
          <Trans>Read the guide</Trans>
        </Button>
      }
    />
  )
}

function MigrationRow({ m }: { m: Migration }) {
  const { i18n } = useLingui()
  const num = useNumber()
  const inboxes = useInboxes().data ?? []
  const members = useMemberMap()
  const presets = usePresets().data ?? []
  const errorText = useErrorText()
  const inbox = m.inbox_id ? inboxes.find((i) => i.id === m.inbox_id) : undefined
  const preset = presets.find((p) => p.id === m.preset)?.name ?? m.preset
  const creator = m.member_id ? members.get(m.member_id) : undefined
  const by = creator ? creator.name || creator.email : m.via
  const date = formatDate(m.created_at, i18n.locale)
  const c = m.counts
  const imported = num(c.imported)
  const skipped = num(c.skipped + c.duplicate)
  const failed = num(c.failed)
  const time = m.waiting_until ? formatDateTime(m.waiting_until, i18n.locale) : ""
  const actions = useRowActions(m)
  const route = [preset, inbox?.name].filter(Boolean).join(" → ")
  const secondary = actions.error ? (
    <span className="text-bad">{errorText(actions.error)}</span>
  ) : m.state === "needs_attention" && m.state_reason ? (
    <span className="text-bad">{m.state_reason}</span>
  ) : isWaiting(m) && time ? (
    <span className="text-warn" data-testid="migration-waiting">
      <Trans>Waiting for the provider's limit; continues at {time}.</Trans>
    </span>
  ) : (
    <>
      {route}
      {" · "}
      {by ? (
        <Trans>
          {by}, {date}
        </Trans>
      ) : (
        date
      )}
    </>
  )
  return (
    <ListRow
      to={`/migrations/${m.id}`}
      icon={
        isHelpdesk(m.source) ? (
          <InboxIcon aria-hidden className="size-4 text-muted-foreground" />
        ) : (
          <MailIcon aria-hidden className="size-4 text-muted-foreground" />
        )
      }
      title={<span title={m.source_address}>{m.source_address}</span>}
      secondary={secondary}
      labels={
        (c.imported > 0 || c.failed > 0 || c.skipped > 0) && (
          <span className="text-caption text-muted-foreground tabular-nums" data-testid="migration-counts">
            <Trans>
              {imported} imported · {skipped} skipped · {failed} failed
            </Trans>
          </span>
        )
      }
      meta={<MigrationStateTag m={m} />}
      date={formatShort(m.created_at, i18n.locale)}
      action={
        <>
          {actions.buttons}
          {actions.dialog}
        </>
      }
      rowId={m.id}
      testId="migration-row"
    />
  )
}

function useRowActions(m: Migration) {
  const { t } = useLingui()
  const [confirm, dialog] = useConfirm()
  const ask = useMigrationConfirms(m)
  const pause = useMigrationStep(m.id, "pause")
  const resume = useMigrationStep(m.id, "resume")
  const retry = useMigrationStep(m.id, "retry")
  const del = useDeleteMigration(m.id)
  const can = (a: Migration["actions"][number]) => m.actions.includes(a)
  const error = pause.error ?? resume.error ?? retry.error ?? ask.error ?? del.error
  const reconnect = m.state === "needs_attention" && (can("set_credentials") || can("sign_in"))
  const early = ["draft", "connected", "scanning", "ready"].includes(m.state)
  const address = m.source_address
  const menu = [
    can("pause") && (
      <DropdownMenuItem key="pause" onClick={() => pause.mutate()} data-testid="migration-pause">
        <Trans>Pause</Trans>
      </DropdownMenuItem>
    ),
    can("resume") && !reconnect && (
      <DropdownMenuItem key="resume" onClick={() => resume.mutate()} data-testid="migration-resume">
        <Trans>Resume</Trans>
      </DropdownMenuItem>
    ),
    can("retry") && (
      <DropdownMenuItem key="retry" onClick={() => retry.mutate()} data-testid="migration-retry">
        <Trans>Retry failed items</Trans>
      </DropdownMenuItem>
    ),
    can("finish") && (
      <DropdownMenuItem key="finish" onClick={ask.finish} data-testid="migration-finish">
        <Trans>Finish</Trans>
      </DropdownMenuItem>
    ),
  ].filter(Boolean)
  const danger = [
    can("cancel") && (
      <DropdownMenuItem key="cancel" variant="destructive" onClick={ask.cancel} data-testid="migration-cancel">
        <Trans>Cancel migration</Trans>
      </DropdownMenuItem>
    ),
    can("remove_history") && (
      <DropdownMenuItem
        key="remove"
        variant="destructive"
        onClick={ask.removeHistory}
        data-testid="migration-remove-history"
      >
        <Trans>Remove imported history</Trans>
      </DropdownMenuItem>
    ),
    can("delete") && (
      <DropdownMenuItem
        key="delete"
        variant="destructive"
        onClick={() =>
          confirm({
            title: t`Delete this migration?`,
            description: t`Its settings, credentials and progress are deleted. Imported conversations stay.`,
            confirm: t`Delete`,
            run: () => del.mutate(),
          })
        }
        data-testid="migration-delete"
      >
        <Trans>Delete</Trans>
      </DropdownMenuItem>
    ),
  ].filter(Boolean)
  const buttons = (
    <div className="flex shrink-0 items-center gap-1.5">
      {reconnect ? (
        <Button
          variant="ink"
          size="bar"
          render={<Link to={`/migrations/${m.id}/connect`} />}
          data-testid="migration-reconnect"
        >
          {m.preset === "microsoft" ? <Trans>Sign in again</Trans> : <Trans>Reconnect</Trans>}
        </Button>
      ) : (
        m.state !== "removed" && (
          <Button
            variant="line"
            size="bar"
            render={<Link to={`/migrations/${m.id}`} />}
            className="phone:hidden"
            data-testid="migration-open"
          >
            {early ? <Trans>Continue</Trans> : <Trans>Open</Trans>}
          </Button>
        )
      )}
      {(menu.length > 0 || danger.length > 0) && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="plain" size="icon-bar" />}
            aria-label={t`More actions for ${address}`}
            data-testid="migration-menu"
          >
            <MoreHorizontalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {menu}
            {menu.length > 0 && danger.length > 0 && <DropdownMenuSeparator />}
            {danger}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
  return {
    buttons,
    error,
    dialog: (
      <>
        {dialog}
        {ask.dialog}
      </>
    ),
  }
}
