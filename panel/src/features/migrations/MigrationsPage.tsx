import { Trans, useLingui } from "@lingui/react/macro"
import { PauseIcon, PlayIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { Box } from "@/components/Box"
import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { ListError } from "@/components/ListError"
import { PageTabs } from "@/components/PageTabs"
import { Pill } from "@/components/Pill"
import { ProductMark } from "@/components/ProductMark"
import { RowSkeletons } from "@/components/RowSkeletons"
import { AttentionCard } from "@/components/SettingsCard"
import { Button } from "@/components/ui/button"
import { Progress as Bar } from "@/components/ui/progress"
import { useNumber } from "@/features/broadcasts/numbers"
import { StateAnnouncement, StatePill, WaitingLine } from "@/features/migrations/parts"
import { OutLink, Note } from "@/features/settings/Note"
import { percentOf, useMigrations, useMigrationStep, usePresets } from "@/features/migrations/queries"
import { isWaiting, needsReconnect } from "@/features/migrations/steps"
import { guideUrl, isHelpdesk } from "@/features/migrations/text"
import { useMigrationConfirms } from "@/features/migrations/useMigrationConfirms"
import { RowMenu } from "@/features/settings/RowMenu"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useAddress } from "@/hooks/use-address"
import type { Migration } from "@/lib/api"
import { formatDate, formatDuration } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { memberName, useMemberMap } from "@/lib/workspace"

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

function Progress({ m }: { m: Migration }) {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const c = m.counts
  const desk = isHelpdesk(m.source)
  const done = num(c.imported + c.duplicate + c.skipped + c.failed)
  const total = num(c.total)
  const imported = num(c.imported)
  const rate = num(m.rate_per_minute ?? 0)
  const left = m.seconds_left ? formatDuration(m.seconds_left, i18n.locale) : ""
  if (m.state === "needs_attention" && m.state_reason) return <p className="text-[13px] text-late">{m.state_reason}</p>
  if (c.total <= 0) return isWaiting(m) ? <WaitingLine m={m} /> : null
  const finished = FINISHED.includes(m.state) || m.state === "syncing"
  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-baseline gap-x-2 text-[13px] tabular-nums">
        <b className="font-semibold">
          {finished ? (
            desk ? (
              <Trans>{imported} conversations imported</Trans>
            ) : (
              <Trans>{imported} messages imported</Trans>
            )
          ) : desk ? (
            <Trans>
              {done} / {total} conversations
            </Trans>
          ) : (
            <Trans>
              {done} / {total} messages
            </Trans>
          )}
        </b>
        {isWaiting(m) ? (
          <WaitingLine m={m} />
        ) : m.state === "copying" && (m.rate_per_minute ?? 0) > 0 ? (
          <span className="text-ink-quiet">
            {left ? (
              <Trans>
                {rate} a minute · about {left} left
              </Trans>
            ) : (
              <Trans>{rate} a minute</Trans>
            )}
          </span>
        ) : m.state === "paused" ? (
          <span className="text-ink-quiet">
            <Trans>Waits until you resume</Trans>
          </span>
        ) : null}
      </p>
      <Bar
        value={percentOf(m)}
        className={cn(
          "[&_[data-slot=progress-track]]:h-2",
          m.state === "completed" && "[&_[data-slot=progress-indicator]]:bg-good"
        )}
        aria-label={desk ? t`Conversations copied` : t`Messages copied`}
      />
    </div>
  )
}

function ImportCard({ m }: { m: Migration }) {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const products = useProducts()
  const members = useMemberMap()
  const presets = usePresets().data ?? []
  const ask = useMigrationConfirms(m)
  const pause = useMigrationStep(m.id, "pause")
  const resume = useMigrationStep(m.id, "resume")
  const retry = useMigrationStep(m.id, "retry")
  const can = (a: Migration["actions"][number]) => m.actions.includes(a)
  const reconnect = needsReconnect(m)
  const product = productOf(products, m.inbox_id ?? null)
  const preset = presets.find((p) => p.id === m.preset)?.name ?? m.preset
  const creator = m.member_id ? members.get(m.member_id) : undefined
  const c = m.counts
  const imported = num(c.imported)
  const skipped = num(c.skipped + c.duplicate)
  const failed = num(c.failed)
  const facts = [
    c.imported + c.failed + c.skipped > 0 && t`${imported} imported · ${skipped} skipped · ${failed} failed`,
    formatDate(m.created_at, i18n.locale),
    creator ? memberName(creator) : m.via,
  ].filter(Boolean)
  return (
    <Box
      label={m.source_address}
      title={
        <span className="flex min-w-0 items-center gap-2">
          {product && <ProductMark inbox={product.inbox} size="sm" />}
          <Link to={`/migrations/${m.id}`} className="truncate outline-none hover:underline focus-visible:underline">
            {preset} · {m.source_address}
          </Link>
        </span>
      }
      actions={<StatePill m={m} />}
      foot={
        <span className="ms-auto flex flex-wrap items-center gap-2">
          <ErrorAlert error={pause.error ?? resume.error ?? retry.error ?? ask.error} />
          {reconnect && (
            <LinkButton size="sm" to={`/migrations/${m.id}/connect`}>
              {m.preset === "microsoft" ? <Trans>Sign in again</Trans> : <Trans>Reconnect</Trans>}
            </LinkButton>
          )}
          {can("pause") && (
            <Button variant="outline" size="sm" disabled={pause.isPending} onClick={() => pause.mutate()}>
              <PauseIcon data-icon="inline-start" />
              <Trans>Pause</Trans>
            </Button>
          )}
          {can("resume") && !reconnect && (
            <Button variant="outline" size="sm" disabled={resume.isPending} onClick={() => resume.mutate()}>
              <PlayIcon data-icon="inline-start" />
              <Trans>Resume</Trans>
            </Button>
          )}
          {m.state === "completed" && m.inbox_id && (
            <LinkButton variant="outline" size="sm" to={`/inbox?product=${m.inbox_id}`}>
              <Trans>Show conversations</Trans>
            </LinkButton>
          )}
          {can("cancel") ? (
            <Button variant="outline" size="sm" disabled={ask.pending} onClick={ask.cancel}>
              <Trans>Cancel migration</Trans>
            </Button>
          ) : (
            can("remove_history") && (
              <Button variant="outline" size="sm" disabled={ask.pending} onClick={ask.removeHistory}>
                <Trans>Remove imported history</Trans>
              </Button>
            )
          )}
          <RowMenu
            name={m.source_address}
            actions={[
              can("retry") && { label: t`Retry failed items`, run: () => retry.mutate() },
              can("finish") && { label: t`Finish`, run: ask.finish },
              can("cancel") &&
                can("remove_history") && {
                  label: t`Remove imported history`,
                  run: ask.removeHistory,
                  destructive: true,
                },
              can("delete") && { label: t`Delete`, run: ask.remove, destructive: true },
            ]}
          />
          {ask.dialog}
        </span>
      }
    >
      <div className="flex flex-col gap-2 px-4 pt-3 pb-4">
        <Progress m={m} />
        <p className="text-[13px] text-ink-quiet">{facts.join(" · ")}</p>
      </div>
    </Box>
  )
}

export default function MigrationsPage() {
  const { t, i18n } = useLingui()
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
          Move the history from your old mailbox and help desk into Yuva. Nothing changes at the source; Yuva only
          reads.
        </Trans>
      }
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
          <PageTabs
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
            ].map((tab) => ({ ...tab, count: <Pill>{i18n.number(tab.count)}</Pill> }))}
          />
          {items.length === 0 ? (
            <Box>
              <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
                <h3 className="text-base font-semibold">
                  <Trans>No imports in this tab</Trans>
                </h3>
                <p className="max-w-[420px] text-ink-quiet">
                  <Trans>The imports you start show here.</Trans>
                </p>
              </div>
            </Box>
          ) : (
            items.map((m) => <ImportCard key={m.id} m={m} />)
          )}
          <p className="text-[13px] text-ink-quiet">
            <Trans>When one finishes, its access details are deleted and the imported conversations stay.</Trans>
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
