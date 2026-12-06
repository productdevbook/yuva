import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronLeftIcon, MessageSquarePlusIcon } from "lucide-react"
import { lazy, Suspense, useState } from "react"
import { Link, useLocation, useNavigate, useParams } from "react-router"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { Page } from "@/components/Page"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { usePersonName } from "@/features/contact/name"
import { useDuplicates } from "@/features/contact/pairs"
import { PersonConversations } from "@/features/contact/PersonConversations"
import { PersonDevice } from "@/features/contact/PersonDevice"
import { PersonFacts } from "@/features/contact/PersonFacts"
import { PersonLists } from "@/features/contact/PersonLists"
import { PersonNotes } from "@/features/contact/PersonNotes"
import { PersonVisits } from "@/features/contact/PersonVisits"
import { useContact, useContactPresence, useUpdateContact } from "@/features/contact/queries"
import type { Contact } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { formatRelative } from "@/lib/format"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { useSession } from "@/lib/session"
import { SHORTCUTS } from "@/lib/shortcuts"
import { useMinute } from "@/lib/sla"
import { toast } from "@/lib/toast"

const MergeDialog = lazy(() => import("@/features/contact/MergeDialog").then((m) => ({ default: m.MergeDialog })))
const EditPersonDialog = lazy(() =>
  import("@/features/contact/EditPersonDialog").then((m) => ({ default: m.EditPersonDialog }))
)
const DeletePersonDialog = lazy(() =>
  import("@/features/contact/DeletePersonDialog").then((m) => ({ default: m.DeletePersonDialog }))
)

function Seen({ contact }: { contact: Contact }) {
  const { i18n } = useLingui()
  const now = useMinute()
  const presence = useContactPresence(contact.id).data
  const seen = presence?.last_seen_at ?? contact.activity?.last_seen_at
  if (presence?.online)
    return (
      <span className="text-good">
        <Trans>Online now</Trans>
      </span>
    )
  if (!seen) return null
  const when = formatRelative(seen, i18n.locale, now)
  return <Trans>Last seen {when}</Trans>
}

function Duplicate({ contact, onMerge }: { contact: Contact; onMerge: (other: Contact) => void }) {
  const { canManage } = useSession()
  const name = usePersonName()
  const { pairs, dismiss } = useDuplicates()
  const pair = pairs.find((p) => p.a.id === contact.id || p.b.id === contact.id)
  if (!pair) return null
  const other = pair.a.id === contact.id ? pair.b : pair.a
  return (
    <Alert className="has-data-[slot=alert-action]:pr-2.5">
      <AlertDescription>
        <Trans>
          There is another{" "}
          <Link to={`/contacts/${other.id}`} className="font-medium underline">
            {name(other)}
          </Link>
          . Are they the same person?
        </Trans>
      </AlertDescription>
      <AlertAction className="static flex gap-2 pt-2">
        {canManage && (
          <Button variant="outline" size="xs" onClick={() => onMerge(other)}>
            <Trans>Merge</Trans>
          </Button>
        )}
        <Button variant="ghost" size="xs" onClick={() => dismiss(pair.key)}>
          <Trans>Not the same</Trans>
        </Button>
      </AlertAction>
    </Alert>
  )
}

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

function Person({ contact, back }: { contact: Contact; back: React.ReactNode }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const name = usePersonName()(contact)
  const [dialog, setDialog] = useState<"edit" | "merge" | "delete" | null>(null)
  const [other, setOther] = useState<Contact>()
  const write = `/inbox?new=conversation&contact=${contact.id}`
  const { actions, unblock } = usePersonActions(contact, name, setDialog)
  const close = () => {
    setDialog(null)
    setOther(undefined)
  }
  usePageActions({
    title: name,
    actions: [
      { id: "person-write", label: t`New conversation`, keys: SHORTCUTS.newMail, run: () => void navigate(write) },
      ...actions,
    ],
  })
  return (
    <Page
      back={back}
      title={name}
      meta={
        <>
          <PersonAvatar name={name} size="sm" />
          <span className="empty:hidden">
            <Seen contact={contact} />
          </span>
        </>
      }
      actions={
        <>
          <LinkButton to={write}>
            <MessageSquarePlusIcon data-icon="inline-start" />
            <Trans>New conversation</Trans>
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
          <PersonVisits contactId={contact.id} />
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
      <Duplicate
        contact={contact}
        onMerge={(c) => {
          setOther(c)
          setDialog("merge")
        }}
      />
      <PersonConversations contact={contact} />
      <Suspense fallback={null}>
        {dialog === "edit" && <EditPersonDialog contact={contact} onClose={close} />}
        {dialog === "merge" && <MergeDialog target={contact} from={other} onClose={close} />}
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
