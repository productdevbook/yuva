import { Trans, useLingui } from "@lingui/react/macro"
import { Badge } from "@/components/ui/badge"
import { Link } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { ListEmpty, ListFrame, ListTabs } from "@/components/List"
import { AttentionCard } from "@/components/SettingsCard"
import { Button } from "@/components/ui/button"
import { useNumber } from "@/features/broadcasts/numbers"
import { MigrationBar, StateAnnouncement, StateBadge, WaitingLine } from "@/features/migrations/parts"
import { Note, OutLink } from "@/features/settings/Note"
import { useMigrations, useMigrationStep, usePresets } from "@/features/migrations/queries"
import { isWaiting, needsReconnect } from "@/features/migrations/steps"
import { guideUrl } from "@/features/migrations/text"
import { useMigrationConfirms } from "@/features/migrations/useMigrationConfirms"
import { RowMenu } from "@/features/settings/RowMenu"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useAddress } from "@/hooks/use-address"
import type { Migration } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { useSession } from "@/lib/session"
import { memberName, useInboxes, useMemberMap } from "@/lib/workspace"

const FINISHED: Migration["state"][] = ["completed", "cancelled", "removed"]

function Result() {
  const result = useAddress().params.get("result")
  if (result === "expired")
    return (
      <Note danger title={<Trans>The sign-in expired</Trans>}>
        <Trans>A sign-in must come back within 10 minutes and works once. Open the migration and sign in again.</Trans>
      </Note>
    )
  if (result === "admin_consented")
    return (
      <Note title={<Trans>Consent granted</Trans>}>
        <Trans>
          Yuva may now read your organization's mailboxes over IMAP, each once its owner signs in. Whoever started the
          migration can open it and sign in with Microsoft again.
        </Trans>
      </Note>
    )
  return null
}

function RowText({ m }: { m: Migration }) {
  const { i18n } = useLingui()
  const num = useNumber()
  const inboxes = useInboxes().data ?? []
  const members = useMemberMap()
  const presets = usePresets().data ?? []
  if (m.state === "needs_attention" && m.state_reason) return <span className="text-late">{m.state_reason}</span>
  if (isWaiting(m)) return <WaitingLine m={m} />
  const creator = m.member_id ? members.get(m.member_id) : undefined
  const c = m.counts
  const imported = num(c.imported)
  const skipped = num(c.skipped + c.duplicate)
  const failed = num(c.failed)
  const route = [
    presets.find((p) => p.id === m.preset)?.name ?? m.preset,
    m.inbox_id && inboxes.find((i) => i.id === m.inbox_id)?.name,
  ]
  return (
    <>
      {route.filter(Boolean).join(" → ")}
      {" · "}
      {[creator ? memberName(creator) : m.via, formatDate(m.created_at, i18n.locale)].filter(Boolean).join(", ")}
      {c.imported + c.failed + c.skipped > 0 && (
        <>
          {" · "}
          <Trans>
            {imported} imported · {skipped} skipped · {failed} failed
          </Trans>
        </>
      )}
    </>
  )
}

function RowEnd({ m }: { m: Migration }) {
  const { t } = useLingui()
  const ask = useMigrationConfirms(m)
  const pause = useMigrationStep(m.id, "pause")
  const resume = useMigrationStep(m.id, "resume")
  const retry = useMigrationStep(m.id, "retry")
  const can = (a: Migration["actions"][number]) => m.actions.includes(a)
  const reconnect = needsReconnect(m)
  return (
    <span className="flex shrink-0 items-center gap-2">
      <ErrorAlert error={pause.error ?? resume.error ?? retry.error ?? ask.error} />
      {reconnect && (
        <LinkButton size="sm" to={`/migrations/${m.id}/connect`}>
          {m.preset === "microsoft" ? <Trans>Sign in again</Trans> : <Trans>Reconnect</Trans>}
        </LinkButton>
      )}
      <StateBadge m={m} />
      <RowMenu
        name={m.source_address}
        actions={[
          can("pause") && { label: t`Pause`, run: () => pause.mutate() },
          can("resume") && !reconnect && { label: t`Resume`, run: () => resume.mutate() },
          can("retry") && { label: t`Retry failed items`, run: () => retry.mutate() },
          can("finish") && { label: t`Finish`, run: ask.finish },
          can("cancel") && { label: t`Cancel migration`, run: ask.cancel, destructive: true },
          can("remove_history") && { label: t`Remove imported history`, run: ask.removeHistory, destructive: true },
          can("delete") && { label: t`Delete`, run: ask.remove, destructive: true },
        ]}
      />
      {ask.dialog}
    </span>
  )
}

export default function MigrationsPage() {
  const { t } = useLingui()
  const { canManage } = useSession()
  const { params } = useAddress()
  const list = useMigrations()
  const all = list.data?.pages.flatMap((p) => p.items) ?? []
  const asked = params.get("show")
  const show = asked === "active" || asked === "finished" ? asked : "all"
  const items = all.filter((m) => show === "all" || (show === "finished") === FINISHED.includes(m.state))
  const stopped = all.find((m) => m.state === "needs_attention")
  const stoppedName = stopped?.source_address
  return (
    <SettingsPage
      part="migrations"
      wide
      intro={
        <Trans>
          Bring the history of a mailbox or help desk; Yuva only reads the source, nothing there is changed.
        </Trans>
      }
      meta={all.length > 0 && <Badge variant="outline">{all.length}</Badge>}
      actions={
        canManage && (
          <LinkButton to="/migrations/new">
            <Trans>New import</Trans>
          </LinkButton>
        )
      }
    >
      <StateAnnouncement items={all} />
      <Result />
      {stopped && (
        <AttentionCard
          title={<Trans>The import of {stoppedName} stopped</Trans>}
          text={stopped.state_reason}
          note={
            needsReconnect(stopped) ? (
              <Trans>Copying continues where it stopped once it is connected again.</Trans>
            ) : undefined
          }
          action={
            needsReconnect(stopped) ? (
              <LinkButton variant="outline" size="sm" to={`/migrations/${stopped.id}/connect`}>
                {stopped.preset === "microsoft" ? <Trans>Sign in again</Trans> : <Trans>Reconnect</Trans>}
              </LinkButton>
            ) : (
              <LinkButton variant="outline" size="sm" to={`/migrations/${stopped.id}`}>
                <Trans>Open</Trans>
              </LinkButton>
            )
          }
        />
      )}
      {list.error && all.length === 0 ? (
        <ListError error={list.error} onRetry={() => void list.refetch()} />
      ) : list.isPending ? (
        <RowSkeletons count={3} />
      ) : all.length === 0 ? (
        <EmptyPage
          title={<Trans>No imports yet</Trans>}
          text={
            <Trans>
              Bring the history of a mailbox or help desk you answer from today, then switch its mail over. Yuva only
              reads the source; nothing there is changed.
            </Trans>
          }
          action={
            <OutLink href={guideUrl("migrate")}>
              <Trans>Read the guide</Trans>
            </OutLink>
          }
        />
      ) : (
        <>
          <ListFrame>
            <ListTabs
              label={t`Show`}
              current={show}
              tabs={[
                { key: "all", label: t`All imports`, count: all.length, to: "/settings/migrations" },
                {
                  key: "active",
                  label: t`Active`,
                  count: all.filter((m) => !FINISHED.includes(m.state)).length,
                  to: "/settings/migrations?show=active",
                },
                {
                  key: "finished",
                  label: t`Finished`,
                  count: all.filter((m) => FINISHED.includes(m.state)).length,
                  to: "/settings/migrations?show=finished",
                },
              ]}
            />
            {items.length === 0 ? (
              <ListEmpty title={<Trans>No imports match this filter.</Trans>} />
            ) : (
              <ul aria-label={t`Imports`} className="[&>*+*]:border-t">
                {items.map((m) => (
                  <li key={m.id} className="flex min-w-0 flex-col gap-2 px-4 py-3 max-sm:px-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex min-w-0 flex-1 flex-col">
                        <Link
                          to={`/migrations/${m.id}`}
                          className="truncate font-medium outline-none hover:underline focus-visible:underline"
                        >
                          {m.source_address}
                        </Link>
                        <span className="text-[13px] leading-[18px] text-ink-quiet">
                          <RowText m={m} />
                        </span>
                      </div>
                      <RowEnd m={m} />
                    </div>
                    {m.state === "copying" && <MigrationBar m={m} />}
                  </li>
                ))}
              </ul>
            )}
          </ListFrame>
          <p className="text-[13px] text-ink-quiet">
            <Trans>
              When one finishes, its access details are deleted and the imported conversations stay. Pause and cancel
              are in the row’s menu.
            </Trans>
          </p>
          {list.hasNextPage && (
            <Button
              variant="outline"
              className="self-start"
              disabled={list.isFetchingNextPage}
              onClick={() => void list.fetchNextPage()}
            >
              <Trans>Show more</Trans>
            </Button>
          )}
        </>
      )}
    </SettingsPage>
  )
}
