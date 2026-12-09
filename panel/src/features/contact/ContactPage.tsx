import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronLeftIcon, EyeIcon, MessageSquareIcon, MessageSquarePlusIcon, UserIcon } from "lucide-react"
import { Suspense, useState } from "react"
import { useLocation, useNavigate, useParams } from "react-router"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { Page } from "@/components/Page"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { UnderlineNav } from "@/components/UnderlineNav"
import { usePersonName } from "@/features/contact/name"
import { PersonConversations } from "@/features/contact/PersonConversations"
import { PersonDevice } from "@/features/contact/PersonDevice"
import { PersonDuplicate } from "@/features/contact/PersonDuplicate"
import { PersonFacts } from "@/features/contact/PersonFacts"
import { PersonLists } from "@/features/contact/PersonLists"
import { PersonMeta } from "@/features/contact/PersonMeta"
import { PersonNotes } from "@/features/contact/PersonNotes"
import { PersonVisits } from "@/features/contact/PersonVisits"
import { useContact, useContactVisits, useUpdateContact } from "@/features/contact/queries"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { useAddress } from "@/hooks/use-address"
import type { Contact } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { lazy } from "@/lib/lazy"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { useSession } from "@/lib/session"
import { SHORTCUTS } from "@/lib/shortcuts"
import { toast } from "@/lib/toast"

const MergeDialog = lazy(() => import("@/features/contact/MergeDialog").then((m) => ({ default: m.MergeDialog })))
const EditPersonDialog = lazy(() =>
  import("@/features/contact/EditPersonDialog").then((m) => ({ default: m.EditPersonDialog }))
)
const DeletePersonDialog = lazy(() =>
  import("@/features/contact/DeletePersonDialog").then((m) => ({ default: m.DeletePersonDialog }))
)

function usePersonActions(contact: Contact, name: string, open: (what: "edit" | "merge" | "delete") => void) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const errorText = useErrorText()
  const update = useUpdateContact(contact.id)
  const blocked = contact.blocked
  const setBlocked = (next: boolean) =>
    update.mutate(
      { blocked: next },
      {
        onSuccess: () =>
          toast(next ? t`${name} is blocked. Their mail is refused.` : t`${name} is no longer blocked`, () =>
            setBlocked(!next)
          ),
        onError: (e) => toast(errorText(e)),
      }
    )
  const actions: PageAction[] = [
    { id: "person-edit", label: t`Edit`, keys: SHORTCUTS.expand, run: () => open("edit") },
    ...(canManage ? [{ id: "person-merge", label: t`Merge with another`, run: () => open("merge") }] : []),
    {
      id: "person-copy",
      label: t`Copy the id`,
      run: () =>
        void navigator.clipboard.writeText(contact.id).then(
          () => toast(t`Copied`),
          () => toast(t`Could not copy`)
        ),
    },
    { id: "person-block", label: blocked ? t`Unblock` : t`Block`, run: () => setBlocked(!blocked) },
    ...(canManage
      ? [
          {
            id: "person-delete",
            label: t`Delete`,
            keys: SHORTCUTS.deleteForever,
            destructive: true,
            run: () => open("delete"),
          },
        ]
      : []),
  ]
  return { actions, unblock: () => setBlocked(false) }
}

type Tab = "overview" | "conversations" | "visits"

function Person({ contact, back }: { contact: Contact; back: React.ReactNode }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { params, set } = useAddress()
  const name = usePersonName()(contact)
  const [dialog, setDialog] = useState<"edit" | "merge" | "delete" | null>(null)
  const write = `/inbox?new=conversation&contact=${contact.id}`
  const { actions, unblock } = usePersonActions(contact, name, setDialog)
  const visits = (useContactVisits(contact.id).data?.pages[0]?.items.length ?? 0) > 0
  const raw = params.get("tab")
  const tab: Tab = raw === "conversations" || (raw === "visits" && visits) ? raw : "overview"
  const to = (next: Tab) => {
    const q = new URLSearchParams(params)
    if (next === "overview") q.delete("tab")
    else q.set("tab", next)
    const out = q.toString()
    return `/contacts/${contact.id}${out ? `?${out}` : ""}`
  }
  const close = () => setDialog(null)
  usePageActions({
    title: name,
    actions: [
      { id: "person-write", label: t`New conversation`, keys: SHORTCUTS.newMail, run: () => void navigate(write) },
      ...actions,
      { id: "person-tab-overview", label: t`Show the overview`, run: () => set({ tab: "" }) },
      { id: "person-tab-conversations", label: t`Show all conversations`, run: () => set({ tab: "conversations" }) },
      ...(visits ? [{ id: "person-tab-visits", label: t`Show visits`, run: () => set({ tab: "visits" }) }] : []),
    ],
  })
  return (
    <Page
      back={back}
      title={
        <span className="flex items-center gap-3">
          <PersonAvatar name={name} size="lg" />
          <span className="min-w-0">{name}</span>
        </span>
      }
      meta={<PersonMeta contact={contact} />}
      nav={
        <UnderlineNav
          label={t`About this person`}
          current={tab}
          items={[
            { key: "overview", to: to("overview"), label: t`Overview`, icon: UserIcon },
            {
              key: "conversations",
              to: to("conversations"),
              label: t`Conversations`,
              icon: MessageSquareIcon,
              count: contact.activity?.conversations,
            },
            ...(visits ? [{ key: "visits", to: to("visits"), label: t`Visits`, icon: EyeIcon }] : []),
          ]}
        />
      }
      actions={
        <>
          <LinkButton to={write}>
            <MessageSquarePlusIcon data-icon="inline-start" />
            <span className="max-sm:sr-only">
              <Trans>New conversation</Trans>
            </span>
          </LinkButton>
          <ActionMenu
            keys={!dialog}
            groups={[actions.filter((a) => !a.destructive), actions.filter((a) => a.destructive)]}
          />
        </>
      }
      aside={
        <>
          <PersonFacts contact={contact} />
          <PersonNotes contactId={contact.id} />
          <PersonLists contactId={contact.id} />
          {contact.client_info && <PersonDevice info={contact.client_info} />}
        </>
      }
    >
      {contact.blocked && (
        <Alert>
          <AlertDescription>
            <Trans>Blocked. Their mail is refused and nothing new reaches the inbox.</Trans>
          </AlertDescription>
          <AlertAction>
            <Button variant="outline" size="xs" onClick={unblock}>
              <Trans>Unblock</Trans>
            </Button>
          </AlertAction>
        </Alert>
      )}
      {tab === "overview" && <PersonDuplicate contact={contact} />}
      {tab === "visits" ? (
        <PersonVisits contactId={contact.id} />
      ) : (
        <PersonConversations
          key={tab}
          contact={contact}
          limit={tab === "overview" ? 4 : undefined}
          more={to("conversations")}
        />
      )}
      <Suspense fallback={null}>
        {dialog === "edit" && <EditPersonDialog contact={contact} onClose={close} />}
        {dialog === "merge" && <MergeDialog target={contact} onClose={close} />}
        {dialog === "delete" && <DeletePersonDialog id={contact.id} name={name} onClose={close} />}
      </Suspense>
    </Page>
  )
}

export function ContactPage() {
  const { t } = useLingui()
  const { contactId = "" } = useParams()
  const { search } = useLocation()
  const contact = useContact(contactId)
  const back = (
    <LinkButton variant="ghost" size="sm" to={`/contacts${search}`} className="-ms-2 self-start">
      <ChevronLeftIcon data-icon="inline-start" className="rtl:rotate-180" />
      <Trans>People</Trans>
    </LinkButton>
  )
  if (contact.data) return <Person key={contactId} contact={contact.data} back={back} />
  return (
    <Page back={back} title={contact.error ? t`People` : <Skeleton className="h-10 w-56" />}>
      <ErrorAlert error={contact.error} onRetry={() => void contact.refetch()} />
    </Page>
  )
}
