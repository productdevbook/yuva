import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ChevronLeftIcon, MessageSquarePlusIcon } from "lucide-react"
import { Suspense, useState } from "react"
import { useRoute, useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { Page } from "@/components/Page"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { usePersonName } from "@/features/contact/name"
import { PersonActivity } from "@/features/contact/PersonActivity"
import { PersonConversations } from "@/features/contact/PersonConversations"
import { PersonDevice } from "@/features/contact/PersonDevice"
import { PersonDuplicate } from "@/features/contact/PersonDuplicate"
import { PersonFacts, PersonProduct, PersonTotals } from "@/features/contact/PersonFacts"
import { PersonLists } from "@/features/contact/PersonLists"
import { PersonMeta } from "@/features/contact/PersonMeta"
import { PersonNotes } from "@/features/contact/PersonNotes"
import { PersonTags } from "@/features/contact/PersonTags"
import { PersonVisits } from "@/features/contact/PersonVisits"
import { useContact, useContactVisits, useUpdateContact } from "@/features/contact/queries"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { useQueryString } from "@/hooks/use-query"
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
const DataExportDialog = lazy(() =>
  import("@/features/contact/DataExportDialog").then((m) => ({ default: m.DataExportDialog }))
)
const DeletePersonDialog = lazy(() =>
  import("@/features/contact/DeletePersonDialog").then((m) => ({ default: m.DeletePersonDialog }))
)

const PersonTagsDialog = lazy(() =>
  import("@/features/contact/TagsDialog").then((m) => ({ default: m.PersonTagsDialog }))
)

type PersonDialog = "edit" | "tags" | "merge" | "export" | "delete"

export function usePersonActions(contact: Contact, name: string, open: (what: PersonDialog) => void) {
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
    { id: "person-tags", label: t`People tags`, keys: SHORTCUTS.tags, run: () => open("tags") },
    ...(canManage
      ? [
          { id: "person-merge", label: t`Merge with another`, run: () => open("merge") },
          { id: "person-export", label: t`Export data`, run: () => open("export") },
        ]
      : []),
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

function Chips({ contact }: { contact: Contact }) {
  const open = contact.activity?.open_conversations ?? 0
  const verified = contact.external_ids.some((x) => x.verified)
  return (
    <>
      {open > 0 && (
        <Badge variant="outline" className="font-medium">
          <Plural value={open} one="# open conversation" other="# open conversations" />
        </Badge>
      )}
      {contact.blocked && (
        <Badge variant="destructive">
          <Trans>Blocked</Trans>
        </Badge>
      )}
      {verified && (
        <Badge variant="outline" className="gap-1.5 font-normal">
          <span aria-hidden className="size-1.5 rounded-full bg-good" />
          <Trans>Identity verified</Trans>
        </Badge>
      )}
    </>
  )
}

function Person({ contact, search }: { contact: Contact; search: string }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const name = usePersonName()(contact)
  const [dialog, setDialog] = useState<PersonDialog | null>(null)
  const write = `/inbox?new=conversation&contact=${contact.id}`
  const { actions, unblock } = usePersonActions(contact, name, setDialog)
  const visits = (useContactVisits(contact.id).data?.pages[0]?.items.length ?? 0) > 0
  const close = () => setDialog(null)
  usePageActions({
    title: name,
    actions: [
      { id: "person-write", label: t`New conversation`, keys: SHORTCUTS.newMail, run: () => void navigate(write) },
      ...actions,
    ],
  })
  return (
    <Page
      crumbs={{
        trail: [{ label: <Trans>People</Trans>, to: `/contacts${search}` }],
        name,
      }}
      title={
        <span className="flex flex-wrap items-center gap-3">
          <PersonAvatar name={name} size="lg" />
          <span className="min-w-0">{name}</span>
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <Chips contact={contact} />
          </span>
        </span>
      }
      meta={<PersonMeta contact={contact} />}
      actions={
        <>
          <ActionMenu
            keys={!dialog}
            groups={[actions.filter((a) => !a.destructive), actions.filter((a) => a.destructive)]}
          />
          <LinkButton to={write}>
            <MessageSquarePlusIcon data-icon="inline-start" />
            <span className="max-sm:sr-only">
              <Trans>New conversation</Trans>
            </span>
          </LinkButton>
        </>
      }
      aside={
        <>
          <PersonFacts contact={contact} />
          <PersonProduct contact={contact} />
          <PersonTotals contact={contact} />
          <PersonTags contact={contact} onEdit={() => setDialog("tags")} />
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
      <PersonDuplicate contact={contact} />
      <PersonConversations contact={contact} />
      <PersonNotes contactId={contact.id} boxed />
      <PersonLists contactId={contact.id} boxed />
      <PersonActivity contact={contact} />
      {visits && <PersonVisits contactId={contact.id} />}
      <Suspense fallback={null}>
        {dialog === "edit" && <EditPersonDialog contact={contact} onClose={close} />}
        {dialog === "tags" && <PersonTagsDialog contactId={contact.id} onClose={close} />}
        {dialog === "merge" && <MergeDialog target={contact} onClose={close} />}
        {dialog === "export" && <DataExportDialog contactId={contact.id} onClose={close} />}
        {dialog === "delete" && <DeletePersonDialog id={contact.id} name={name} onClose={close} />}
      </Suspense>
    </Page>
  )
}

export function ContactPage() {
  const { t } = useLingui()
  const { contactId } = useRoute("contacts-contactId").params
  const search = useQueryString()
  const contact = useContact(contactId)
  const back = (
    <LinkButton variant="ghost" size="sm" to={`/contacts${search}`} className="-ms-2 self-start">
      <ChevronLeftIcon data-icon="inline-start" className="rtl:rotate-180" />
      <Trans>People</Trans>
    </LinkButton>
  )
  if (contact.data) return <Person key={contactId} contact={contact.data} search={search} />
  return (
    <Page back={back} title={contact.error ? t`People` : <Skeleton className="h-10 w-56" />}>
      <ErrorAlert error={contact.error} onRetry={() => void contact.refetch()} />
    </Page>
  )
}
