import "@/features/changelog/i18n"

import { Trans, useLingui } from "@lingui/react/macro"
import { MegaphoneIcon, PlusIcon } from "lucide-react"
import { useState } from "react"

import { Page } from "@/components/Page"
import { PanelDialog } from "@/components/PanelDialog"
import { Button } from "@/components/ui/button"
import { ChangelogPreview } from "@/features/changelog/ChangelogPreview"
import { ChangelogSettings } from "@/features/changelog/ChangelogSettings"
import { CreateChangelog } from "@/features/changelog/CreateChangelog"
import { Entries } from "@/features/changelog/Entries"
import { NewEntry } from "@/features/changelog/NewEntry"
import { useChangelogs, useUpdateChangelog } from "@/features/changelog/queries"
import { UpdatesStats } from "@/features/changelog/UpdatesStats"
import { useMailed } from "@/features/changelog/useMailed"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { PageList } from "@/features/public/PageList"
import { PageSub } from "@/features/public/PageSub"
import { useGo } from "@/features/public/useGo"
import { usePageMenu } from "@/features/public/usePageMenu"
import { usePublicPage } from "@/features/public/usePublicPage"
import { useAddress } from "@/hooks/use-address"
import type { Changelog, Inbox } from "@/lib/api"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { useSession } from "@/lib/session"

function Updates({
  changelogs,
  menu,
  notice,
  stats,
  onStats,
}: {
  changelogs: Changelog[]
  menu: React.ReactNode
  notice?: React.ReactNode
  stats: boolean
  onStats: (open: boolean) => void
}) {
  const { t } = useLingui()
  const { params, set } = useAddress()
  const asked = params.get("new") === "1"
  const [chosen, choose] = useState(false)
  const writing = chosen || asked
  const setWriting = (on: boolean) => {
    choose(on)
    if (!on && asked) set({ new: "" })
  }
  const label = t`New post`
  const one = changelogs.length === 1 ? changelogs[0] : undefined
  usePageActions({
    title: t`Updates`,
    actions: [{ id: "updates-new", label, keys: "c", run: () => setWriting(true) }],
  })
  const button = (
    <Button title={`${label} (c)`} onClick={() => setWriting(true)}>
      <PlusIcon aria-hidden className="y-i" size={16} />
      {label}
    </Button>
  )
  return (
    <Page
      title={t`Updates`}
      sub={
        <PageSub name={one?.name} published={one?.published}>
          <Trans>What is new in your products; it shows on your changelog page and in the chat window.</Trans>
        </PageSub>
      }
      actions={
        <>
          {changelogs.some((c) => c.counts.entries > 0) && button}
          {menu}
        </>
      }
      page="Updates"
    >
      {notice}
      <Entries changelogs={changelogs} create={button} />
      {stats && <StatsDialog changelogs={changelogs} onClose={() => onStats(false)} />}
      {writing && <NewEntry changelogs={changelogs} onClose={() => setWriting(false)} />}
    </Page>
  )
}

function useReachItem(open: (on: boolean) => void): PageAction {
  const { t } = useLingui()
  return { id: "updates-reach", label: t`Posts and reach`, run: () => open(true) }
}

function StatsDialog({ changelogs, onClose }: { changelogs: Changelog[]; onClose: () => void }) {
  const mailed = useMailed(changelogs)
  return (
    <PanelDialog title={<Trans>Posts and reach</Trans>} onClose={onClose} className="sm:max-w-[640px]">
      <UpdatesStats changelogs={changelogs} mailed={mailed} />
    </PanelDialog>
  )
}

function OneChangelog({ changelog }: { changelog: Changelog }) {
  const { t } = useLingui()
  const { go } = useGo()
  const { set } = useAddress()
  const { canManage } = useSession()
  const save = useUpdateChangelog(changelog.id)
  const [stats, setStats] = useState(false)
  const reach = useReachItem(setStats)
  const menu = usePageMenu({
    title: t`Updates`,
    page: changelog,
    save,
    preview: (onClose) => <ChangelogPreview changelog={changelog} onClose={onClose} />,
    extra: [
      reach,
      ...(canManage
        ? [
            { id: "updates-lists", label: t`Subscribers`, run: () => go("/broadcasts/lists") },
            { id: "updates-settings", label: t`Settings`, run: () => set({ tab: "settings" }) },
          ]
        : []),
    ],
  })
  return <Updates changelogs={[changelog]} menu={menu.menu} notice={menu.rest} stats={stats} onStats={setStats} />
}

function ManyChangelogs({ changelogs, missing }: { changelogs: Changelog[]; missing: Inbox[] }) {
  const { t } = useLingui()
  const [creating, setCreating] = useState(false)
  const [stats, setStats] = useState(false)
  const reach = useReachItem(setStats)
  usePageActions({ title: t`Updates`, actions: [reach] })
  return (
    <>
      <Updates
        changelogs={changelogs}
        stats={stats}
        onStats={setStats}
        menu={
          <ActionMenu
            keys
            groups={[
              [reach],
              missing.length > 0
                ? [{ id: "updates-create", label: t`Create changelog`, run: () => setCreating(true) }]
                : [],
            ]}
          />
        }
      />
      {creating && <CreateChangelog inboxes={missing} onClose={() => setCreating(false)} />}
    </>
  )
}

export function UpdatesPage() {
  const { t } = useLingui()
  const { params, set } = useAddress()
  const { canManage } = useSession()
  const changelogs = useChangelogs()
  const { pages, current, missing } = usePublicPage(changelogs.data)
  if (current) {
    if (params.get("tab") === "settings" && canManage)
      return <ChangelogSettings key={current.id} changelog={current} onBack={() => set({ tab: "" })} />
    return <OneChangelog key={current.id} changelog={current} />
  }
  if (pages.length > 0) return <ManyChangelogs changelogs={pages} missing={missing} />
  return (
    <PageList
      title={t`Updates`}
      icon={<MegaphoneIcon />}
      text={<Trans>Tell customers what is new, on a public page, in the widget and by mail.</Trans>}
      create={t`Create changelog`}
      query={changelogs}
      pages={pages}
      missing={missing}
      dialog={(inboxes, onClose) => <CreateChangelog inboxes={inboxes} onClose={onClose} />}
    />
  )
}
