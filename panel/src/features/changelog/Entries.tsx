import { Trans, useLingui } from "@lingui/react/macro"
import { MegaphoneIcon, TriangleAlertIcon } from "lucide-react"
import { useRef } from "react"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { PickSelect } from "@/components/PickSelect"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SearchField } from "@/components/SearchField"
import { LinkButton } from "@/components/LinkButton"
import { Button } from "@/components/ui/button"
import { EntryBulk } from "@/features/changelog/EntryBulk"
import { useAllEntries, useEntries } from "@/features/changelog/queries"
import { EntryTable, whenOf as when } from "@/features/changelog/EntryTable"
import { entryTitle, LABELS, useFailureText, useLabelText } from "@/features/changelog/text"
import { UpdatesStats } from "@/features/changelog/UpdatesStats"
import { MoreButton } from "@/features/inbox/MoreButton"
import { Box } from "@/features/public/Box"
import { Callout } from "@/features/public/Callout"
import { ViewTabs } from "@/features/public/ViewTabs"
import { useMailed } from "@/features/changelog/useMailed"
import { useBulkRun } from "@/features/public/useBulkRun"
import { useGo } from "@/features/public/useGo"
import { useAddress } from "@/hooks/use-address"
import { useRows } from "@/hooks/use-rows"
import type { Changelog, ChangelogEntrySummary } from "@/lib/api"
import { useLanguageName } from "@/lib/format"
import { usePageActions } from "@/lib/pageActions"

const ANY = "any"
const STATES = ["draft", "scheduled", "published"] as const

export function Entries({ changelogs, create }: { changelogs: Changelog[]; create: React.ReactNode }) {
  const { t, i18n } = useLingui()
  const { params, set } = useAddress()
  const { at } = useGo()
  const language = useLanguageName()
  const labelText = useLabelText()
  const failureText = useFailureText()
  const input = useRef<HTMLInputElement>(null)
  const state = STATES.find((s) => s === params.get("state"))
  const label = LABELS.find((l) => l === params.get("label"))
  const locale = params.get("locale") ?? ""
  const q = params.get("q") ?? ""
  const needle = q.trim().toLowerCase()
  const filters = { state, label }
  const one = changelogs.length === 1 ? changelogs[0].id : ""
  const single = useEntries(one, filters)
  const merged = useAllEntries(one ? [] : changelogs.map((c) => c.id), filters)
  const loading = one ? single.isPending : merged.isPending
  const error = one ? single.error : merged.error
  const items = one ? (single.data?.pages.flatMap((p) => p.items) ?? []) : merged.data
  const logOf = (e: ChangelogEntrySummary) => changelogs.find((c) => c.id === e.changelog_id)
  const main = (e: ChangelogEntrySummary) => logOf(e)?.default_locale ?? ""
  const titleOf = (e: ChangelogEntrySummary) => entryTitle(e.translations, i18n.locale, main(e))
  const rows = items
    .filter((e) => !locale || e.translations.some((x) => x.locale === locale))
    .filter((e) => !needle || e.translations.some((x) => x.title.toLowerCase().includes(needle)))
    .toSorted((a, b) => when(b).localeCompare(when(a)))
  const to = (e: ChangelogEntrySummary) => at(`/updates/${e.changelog_id}/entries/${e.id}`, { locale: main(e) })
  const list = useRows({
    title: t`Updates`,
    rows,
    to,
    scope: `${one}|${state}|${label}|${locale}|${needle}`,
    selectable: () => true,
  })
  const run = useBulkRun((id) => {
    const e = items.find((x) => x.id === id)
    return e && titleOf(e)
  }, list.selection)
  const search = t`Search posts`
  usePageActions({
    title: t`Updates`,
    actions: [{ id: "updates-search", label: search, run: () => input.current?.focus() }],
  })
  const locales = [...new Set(changelogs.flatMap((c) => c.locales))]
  const narrowed = !!(needle || state || label || locale)
  const blank = !loading && !error && items.length === 0 && !narrowed
  const failed = items.find((e) => e.schedule_failed)
  const counts = changelogs.reduce(
    (n, c) => ({
      all: n.all + c.counts.entries,
      published: n.published + c.counts.published,
      scheduled: n.scheduled + c.counts.scheduled,
    }),
    { all: 0, published: 0, scheduled: 0 }
  )
  const mailed = useMailed(changelogs)
  return (
    <>
      {failed?.schedule_failed && (
        <Callout
          tone="late"
          icon={<TriangleAlertIcon />}
          title={<Trans>{titleOf(failed)}: publishing on schedule failed</Trans>}
          actions={
            <LinkButton size="sm" to={to(failed)}>
              <Trans>Look</Trans>
            </LinkButton>
          }
        >
          {failureText[failed.schedule_failed.reason]} <Trans>It is still a draft and nobody has seen it.</Trans>
        </Callout>
      )}
      {!blank && <UpdatesStats changelogs={changelogs} mailed={mailed} />}
      {list.selection.count > 0 ? (
        <EntryBulk
          rows={rows}
          mayPublish={changelogs.some((c) => c.can_publish)}
          selection={list.selection}
          run={run}
        />
      ) : (
        !blank && (
          <SearchField input={input} label={search} value={q} onChange={(v) => set({ q: v })} onKey={list.onKey} />
        )
      )}
      {run.dialog}
      {error && items.length === 0 ? (
        <ListError error={error} onRetry={() => void single.refetch()} />
      ) : loading ? (
        <RowSkeletons />
      ) : blank ? (
        <EmptyPage
          icon={<MegaphoneIcon />}
          title={<Trans>Nothing told yet</Trans>}
          text={<Trans>Write what changed. Customers see it on the page, in the widget and in the apps.</Trans>}
          action={create}
        />
      ) : (
        <Box
          bar={
            <ViewTabs
              label={t`Status`}
              value={state ?? ANY}
              onChange={(v) => set({ state: v === ANY ? "" : v })}
              views={[
                [ANY, t`All`, counts.all],
                ["draft", t`Drafts`, counts.all - counts.published - counts.scheduled],
                ["scheduled", t`Scheduled`, counts.scheduled],
                ["published", t`Published`, counts.published],
              ]}
            />
          }
          side={
            <>
              <div className="w-36">
                <PickSelect
                  label={t`Label`}
                  value={label ?? ANY}
                  options={[[ANY, t`All labels`], ...LABELS.map((l): [string, string] => [l, labelText[l]])]}
                  onChange={(v) => set({ label: v === ANY ? "" : v })}
                />
              </div>
              {locales.length > 1 && (
                <div className="w-40">
                  <PickSelect
                    label={t`Language`}
                    value={locale || ANY}
                    options={[[ANY, t`All languages`], ...locales.map((l): [string, string] => [l, language(l)])]}
                    onChange={(v) => set({ locale: v === ANY ? "" : v })}
                  />
                </div>
              )}
            </>
          }
          foot={<Trans>E-mail: recipients of the broadcasts made from the post.</Trans>}
        >
          {rows.length === 0 ? (
            <EmptyPage
              title={<Trans>No post matches.</Trans>}
              action={
                <Button variant="outline" onClick={() => set({ q: "", state: "", label: "", locale: "" })}>
                  <Trans>Clear the filters</Trans>
                </Button>
              }
            />
          ) : (
            <EntryTable list={list} changelogs={changelogs} mailed={mailed} />
          )}
        </Box>
      )}
      {one && <MoreButton query={single} />}
    </>
  )
}
