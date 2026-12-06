import { Trans, useLingui } from "@lingui/react/macro"
import {
  ClockIcon,
  CodeIcon,
  MessageSquareIcon,
  RadioIcon,
  SendIcon,
  SettingsIcon,
  UserRoundCheckIcon,
  UsersIcon,
} from "lucide-react"
import { useState } from "react"
import { useLocation, useParams } from "react-router"

import { LinkButton } from "@/components/LinkButton"
import { SideNav } from "@/components/SideNav"
import { SaveForm } from "@/components/SaveForm"
import { AssignmentFields } from "@/features/settings/AssignmentFields"
import { Loaded } from "@/features/settings/Loaded"
import { Note } from "@/features/settings/Note"
import { ChatTab, GeneralTab } from "@/features/settings/products/ChatTab"
import { Delegates } from "@/features/settings/products/Delegates"
import { DangerZone, DeveloperParts } from "@/features/settings/products/DeveloperTab"
import { changes, draftOf, problems } from "@/features/settings/products/draft"
import { HoursTab } from "@/features/settings/products/HoursTab"
import { useInbox, useSaveInbox } from "@/features/settings/products/inboxQueries"
import { LockedMailbox } from "@/features/settings/products/LockedMailbox"
import { ProductChannels } from "@/features/settings/products/ProductChannels"
import { ProductMembers } from "@/features/settings/products/ProductMembers"
import { SenderTab, SesTenant } from "@/features/settings/products/SenderTab"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useAddress } from "@/hooks/use-address"
import type { Inbox } from "@/lib/api"
import { managesInbox, readsMailbox } from "@/lib/mailbox"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

const TABS = ["general", "channels", "chat", "hours", "members", "delegates", "mail", "developer"] as const

const ICONS = {
  general: SettingsIcon,
  channels: RadioIcon,
  chat: MessageSquareIcon,
  hours: ClockIcon,
  members: UsersIcon,
  delegates: UserRoundCheckIcon,
  mail: SendIcon,
  developer: CodeIcon,
}

type Tab = (typeof TABS)[number]

function useBack(inbox?: Inbox) {
  const { t } = useLingui()
  const product = productOf(useProducts(), inbox?.id ?? null)
  return product && product.id !== inbox?.id
    ? { to: `/settings/inboxes/${product.id}`, label: product.inbox.name }
    : { to: "/settings/products", label: t`Products` }
}

function Editor({ inbox }: { inbox: Inbox }) {
  const { t } = useLingui()
  const { canManage: manager } = useSession()
  const canManage = managesInbox(inbox, manager)
  const personal = !!inbox.mailbox
  const back = useBack(inbox)
  const { params } = useAddress()
  const { pathname } = useLocation()
  const [d, setD] = useState(() => draftOf(inbox))
  const save = useSaveInbox(inbox)
  const body = changes(inbox, d)
  const tabs = TABS.filter((x) =>
    x === "members"
      ? !personal
      : x === "delegates"
        ? personal
        : x === "developer"
          ? canManage
          : x === "chat"
            ? d.purpose !== "mail"
            : true
  )
  const asked = params.get("tab") as Tab | null
  const tab = asked && tabs.includes(asked) ? asked : "general"
  const label: Record<Tab, string> = {
    general: t({ message: "General", context: "inbox settings tab" }),
    channels: t`Channels`,
    chat: t`Chat`,
    hours: t`Hours`,
    members: t`Members`,
    delegates: t`Delegates`,
    mail: t`Sender`,
    developer: t`Developers`,
  }
  const form = {
    d,
    inbox,
    locked: !canManage,
    set: (p: Partial<typeof d>) => {
      save.reset()
      setD((x) => ({ ...x, ...p }))
    },
  }
  const bad = problems(d)
  const fields = {
    general: <GeneralTab {...form} />,
    channels: null,
    delegates: null,
    chat: <ChatTab {...form} />,
    hours: <HoursTab {...form} />,
    members: d.purpose !== "mail" && (
      <AssignmentFields
        scope="inbox"
        mode={d.assignMode}
        cap={d.assignCap}
        disabled={!canManage}
        onMode={(assignMode) => form.set({ assignMode })}
        onCap={(assignCap) => form.set({ assignCap })}
      />
    ),
    mail: <SenderTab {...form} />,
    developer: null,
  }[tab]
  const changed = canManage && Object.keys(body).length > 0
  return (
    <SettingsPage
      part="products"
      back={back}
      title={label[tab]}
      list={tab === "channels"}
      side={
        <SideNav
          label={inbox.name}
          current={tab}
          sticky={false}
          groups={[
            {
              label: inbox.name,
              items: tabs.map((x) => {
                const Icon = ICONS[x]
                return {
                  key: x,
                  to: x === "general" ? pathname : `${pathname}?tab=${x}`,
                  label: label[x],
                  icon: <Icon />,
                }
              }),
            },
          ]}
        />
      }
      actions={
        tab === "channels" &&
        manager && (
          <LinkButton to={`/setup/${inbox.id}`}>
            <Trans>Add channel</Trans>
          </LinkButton>
        )
      }
    >
      {tab === "channels" && <ProductChannels inbox={inbox} />}
      {tab === "members" && <ProductMembers inbox={inbox} />}
      {tab === "delegates" && <Delegates inbox={inbox} />}
      {(fields || changed) && (
        <SaveForm
          changed={changed}
          ready={!Object.values(bad).some(Boolean)}
          saving={save.isPending}
          error={save.error}
          onSave={() =>
            save.mutate(body, {
              onSuccess: (saved) => {
                setD(draftOf(saved))
                toast(t`Saved`)
              },
            })
          }
        >
          {fields}
        </SaveForm>
      )}
      {tab === "mail" && <SesTenant inbox={inbox} />}
      {tab === "general" && <DangerZone inbox={inbox} />}
      {tab === "developer" && <DeveloperParts inbox={inbox} />}
    </SettingsPage>
  )
}

function Closed({ inbox }: { inbox: Inbox }) {
  return (
    <SettingsPage part="products" back={useBack(inbox)} title={inbox.name}>
      {readsMailbox(inbox) ? (
        <Note>
          <Trans>Only the owner of a personal mailbox manages its settings.</Trans>
        </Note>
      ) : (
        <LockedMailbox inbox={inbox} />
      )}
    </SettingsPage>
  )
}

export function ProductSettingsPage() {
  const { inboxId = "" } = useParams()
  const query = useInbox(inboxId)
  const inbox = query.data
  const back = useBack(inbox)
  if (!inbox)
    return (
      <SettingsPage part="products" back={back}>
        <Loaded query={query}>{() => null}</Loaded>
      </SettingsPage>
    )
  return inbox.mailbox && inbox.mailbox.access !== "owner" ? (
    <Closed key={inbox.id} inbox={inbox} />
  ) : (
    <Editor key={inbox.id} inbox={inbox} />
  )
}
