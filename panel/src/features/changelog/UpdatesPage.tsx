import "@/features/changelog/i18n"

import { Trans, useLingui } from "@lingui/react/macro"
import { MegaphoneIcon, PlusIcon } from "lucide-react"
import { useState } from "react"

import { PublicNav } from "@/features/public/PublicNav"
import { Page } from "@/components/Page"
import { Button } from "@/components/ui/button"
import { ChangelogPreview } from "@/features/changelog/ChangelogPreview"
import { ChangelogSettings } from "@/features/changelog/ChangelogSettings"
import { CreateChangelog } from "@/features/changelog/CreateChangelog"
import { Entries } from "@/features/changelog/Entries"
import { NewEntry } from "@/features/changelog/NewEntry"
import { useChangelogs, useUpdateChangelog } from "@/features/changelog/queries"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { OpenButton } from "@/features/public/OpenButton"
import { PageList } from "@/features/public/PageList"
import { PageMeta } from "@/features/public/PageMeta"
import { useGo } from "@/features/public/useGo"
import { usePageMenu } from "@/features/public/usePageMenu"
import { usePublicPage } from "@/features/public/usePublicPage"
import { useAddress } from "@/hooks/use-address"
import type { Changelog, Inbox } from "@/lib/api"
import { usePageActions } from "@/lib/pageActions"
import { useSession } from "@/lib/session"

function Updates({
  changelogs,
  menu,
  notice,
}: {
  changelogs: Changelog[]
  menu: React.ReactNode
  notice?: React.ReactNode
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
      <PlusIcon data-icon="inline-start" />
      {label}
    </Button>
  )
  return (
    <Page
      title={t`Public pages`}
      heading={one ? one.name : t`Updates`}
      tabs={<PublicNav />}
      sub={
        one && (
          <PageMeta
            published={one.published}
            url={one.url}
            locales={one.locales}
            main={one.default_locale}
            more={<Trans>Shown in web chat and the apps</Trans>}
          />
        )
      }
      actions={
        <>
          {one?.published && (
            <OpenButton href={one.url} className="max-sm:hidden">
              <Trans>Open page</Trans>
            </OpenButton>
          )}
          {menu}
          {changelogs.some((c) => c.counts.entries > 0) && button}
        </>
      }
    >
      {notice}
      <Entries changelogs={changelogs} create={button} />
      {writing && <NewEntry changelogs={changelogs} onClose={() => setWriting(false)} />}
    </Page>
  )
}

function OneChangelog({ changelog }: { changelog: Changelog }) {
  const { t } = useLingui()
  const { go } = useGo()
  const { set } = useAddress()
  const { canManage } = useSession()
  const save = useUpdateChangelog(changelog.id)
  const menu = usePageMenu({
    title: t`Updates`,
    page: changelog,
    save,
    preview: (onClose) => <ChangelogPreview changelog={changelog} onClose={onClose} />,
    extra: canManage
      ? [
          { id: "updates-lists", label: t`Subscribers`, run: () => go("/broadcasts/lists") },
          { id: "updates-settings", label: t`Settings`, run: () => set({ tab: "settings" }) },
        ]
      : [],
  })
  return <Updates changelogs={[changelog]} menu={menu.menu} notice={menu.rest} />
}

function ManyChangelogs({ changelogs, missing }: { changelogs: Changelog[]; missing: Inbox[] }) {
  const { t } = useLingui()
  const [creating, setCreating] = useState(false)
  return (
    <>
      <Updates
        changelogs={changelogs}
        menu={
          missing.length > 0 && (
            <ActionMenu
              keys
              groups={[[{ id: "updates-create", label: t`Create changelog`, run: () => setCreating(true) }]]}
            />
          )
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
