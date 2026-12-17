import { Trans, useLingui } from "@lingui/react/macro"
import {
  CalendarOffIcon,
  ClockIcon,
  CodeIcon,
  MessageSquareIcon,
  PlusIcon,
  RadioIcon,
  SendIcon,
  SettingsIcon,
  UserRoundCheckIcon,
  UsersIcon,
} from "lucide-react"
import { useState } from "react"
import { useRoute } from "@hamur/adapter-react"

import { LinkButton } from "@/components/LinkButton"
import { CardStack } from "@/components/SettingsCard"
import { useCounts } from "@/features/inbox/queries"
import { Loaded } from "@/features/settings/Loaded"
import { Note } from "@/features/settings/Note"
import { ChatCards } from "@/features/settings/products/ChatTab"
import { Delegates } from "@/features/settings/products/Delegates"
import { DeveloperCards } from "@/features/settings/products/DeveloperTab"
import { draftOf } from "@/features/settings/products/draft"
import { DeleteCard, GeneralIntro, LanguageCard, NameCard, UsageCard } from "@/features/settings/products/GeneralCards"
import { HoursCards } from "@/features/settings/products/HoursTab"
import { useInbox } from "@/features/settings/products/inboxQueries"
import { LockedMailbox } from "@/features/settings/products/LockedMailbox"
import { OutOfOfficeCard } from "@/features/settings/products/OutOfOffice"
import type { CardDraft } from "@/features/settings/products/ProductCard"
import { ProductChannels } from "@/features/settings/products/ProductChannels"
import { AssignmentCard, ProductMembers } from "@/features/settings/products/ProductMembers"
import { ProductNav } from "@/features/settings/products/ProductNav"
import { SenderCards, SesTenant } from "@/features/settings/products/SenderTab"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useAddress } from "@/hooks/use-address"
import type { Inbox } from "@/lib/api"
import { managesInbox, readsMailbox } from "@/lib/mailbox"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"

const TABS = ["general", "channels", "chat", "hours", "members", "delegates", "away", "mail", "developer"] as const

const ICONS = {
  general: SettingsIcon,
  channels: RadioIcon,
  chat: MessageSquareIcon,
  hours: ClockIcon,
  members: UsersIcon,
  delegates: UserRoundCheckIcon,
  away: CalendarOffIcon,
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

function Body({ tab, draft }: { tab: Tab; draft: CardDraft }) {
  const counts = useCounts(["conversation"], null).data
  const open = counts?.inboxes.find((c) => c.id === draft.inbox.id)?.count ?? (counts ? 0 : undefined)
  const { inbox } = draft
  switch (tab) {
    case "channels":
      return <ProductChannels inbox={inbox} />
    case "chat":
      return <ChatCards draft={draft} />
    case "hours":
      return <HoursCards draft={draft} />
    case "members":
      return (
        <>
          <AssignmentCard draft={draft} />
          <ProductMembers inbox={inbox} />
        </>
      )
    case "delegates":
      return <Delegates inbox={inbox} />
    case "away":
      return <OutOfOfficeCard inbox={inbox} />
    case "mail":
      return (
        <>
          <SenderCards draft={draft} />
          <SesTenant inbox={inbox} />
        </>
      )
    case "developer":
      return <DeveloperCards inbox={inbox} />
    default:
      return (
        <>
          <GeneralIntro draft={draft} open={open} />
          <UsageCard draft={draft} />
          <NameCard draft={draft} />
          <LanguageCard draft={draft} />
          <DeleteCard draft={draft} />
        </>
      )
  }
}

function Editor({ inbox }: { inbox: Inbox }) {
  const { t } = useLingui()
  const { canManage: manager } = useSession()
  const canManage = managesInbox(inbox, manager)
  const personal = !!inbox.mailbox
  const back = useBack(inbox)
  const { params } = useAddress()
  const { path: pathname } = useRoute()
  const [d, setD] = useState(() => draftOf(inbox))
  const tabs = TABS.filter((x) =>
    x === "members"
      ? !personal
      : x === "delegates" || x === "away"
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
    hours: t`Office hours`,
    members: t`Members`,
    delegates: t`Delegates`,
    away: t`Out of office`,
    mail: t`Sender`,
    developer: t`Developers`,
  }
  const text: Partial<Record<Tab, React.ReactNode>> = {
    channels: (
      <Trans>Where customers write to {inbox.name}; each channel has its own page for settings and install.</Trans>
    ),
    chat: <Trans>What customers see in the chat window and the categories they pick when they send feedback.</Trans>,
    hours: (
      <Trans>
        The days and hours {inbox.name} counts as open; the chat window and automatic assignment follow them.
      </Trans>
    ),
    members: <Trans>Who sees and answers the conversations of {inbox.name}, and who new ones go to.</Trans>,
    mail: (
      <Trans>The sender details under broadcasts, the signature of e-mail replies and the sending reputation.</Trans>
    ),
    developer: (
      <Trans>
        The endpoints that receive what happens in {inbox.name}, the secret that signs your users in, and the API keys.
      </Trans>
    ),
  }
  return (
    <SettingsPage
      part="products"
      back={back}
      title={tab === "general" ? inbox.name : label[tab]}
      side={
        <ProductNav
          inbox={inbox}
          current={tab}
          items={tabs.map((x) => {
            const Icon = ICONS[x]
            return {
              key: x,
              to: x === "general" ? pathname : `${pathname}?tab=${x}`,
              label: label[x],
              icon: <Icon />,
            }
          })}
        />
      }
      actions={
        tab === "channels" &&
        manager && (
          <LinkButton to={`/setup/${inbox.id}`}>
            <PlusIcon data-icon="inline-start" />
            <Trans>Add channel</Trans>
          </LinkButton>
        )
      }
    >
      <CardStack>
        {text[tab] && <p className="-mt-2 mb-2 text-sm text-muted-foreground">{text[tab]}</p>}
        <Body tab={tab} draft={{ d, setD, inbox, locked: !canManage }} />
      </CardStack>
    </SettingsPage>
  )
}

function Closed({ inbox }: { inbox: Inbox }) {
  return (
    <SettingsPage part="products" back={useBack(inbox)} title={inbox.name}>
      {readsMailbox(inbox) ? (
        <CardStack>
          <Note>
            <Trans>Only the owner of a personal mailbox manages its settings.</Trans>
          </Note>
          <OutOfOfficeCard inbox={inbox} />
        </CardStack>
      ) : (
        <LockedMailbox inbox={inbox} />
      )}
    </SettingsPage>
  )
}

export function ProductSettingsPage() {
  const { inboxId } = useRoute("settings-inboxes-inboxId").params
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
