import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useQueryClient } from "@tanstack/react-query"
import { BanIcon, ChevronLeftIcon, ChevronRightIcon, MailIcon } from "lucide-react"
import { Suspense, useState } from "react"
import { useRoute, useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { Page } from "@/components/Page"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Pill } from "@/components/Pill"
import { Skeleton } from "@/components/ui/skeleton"
import { usePersonName } from "@/features/contact/name"
import { PersonConversations } from "@/features/contact/PersonConversations"
import { PersonFacts, PersonProduct, PersonTotals } from "@/features/contact/PersonFacts"
import { PersonLists, useConsentRecords } from "@/features/contact/PersonLists"
import { PersonMeta } from "@/features/contact/PersonMeta"
import { PersonNotes } from "@/features/contact/PersonNotes"
import { useContact, useUpdateContact } from "@/features/contact/queries"
import { queryOf } from "@/features/contact/views"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { useQueryString } from "@/hooks/use-query"
import type { Contact } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { keys } from "@/lib/keys"
import { lazy } from "@/lib/lazy"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { useProduct } from "@/lib/products"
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

const PersonActivityDrawer = lazy(() =>
  import("@/features/contact/PersonActivityDrawer").then((m) => ({ default: m.PersonActivityDrawer }))
)

type PersonDialog = "edit" | "tags" | "merge" | "export" | "delete" | "activity"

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

function Badges({ contact }: { contact: Contact }) {
  const open = contact.activity?.open_conversations ?? 0
  return (
    <>
      {open > 0 && (
        <Pill tone="warn">
          <Plural value={open} one="# open conversation" other="# open conversations" />
        </Pill>
      )}
      {contact.blocked && (
        <Pill tone="bad">
          <Trans>Blocked</Trans>
        </Pill>
      )}
    </>
  )
}

function useNeighbours(id: string, search: string) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const { workspaceId: ws } = useSession()
  const product = useProduct().id
  const query = { ...queryOf(new URLSearchParams(search)), product_inbox_id: product || undefined }
  const list = useQueryClient().getQueryData<{ pages: { items: Contact[] }[] }>([
    ...keys.contactSearch(ws),
    "directory",
    query,
  ])
  const items = list?.pages.flatMap((p) => p.items) ?? []
  const i = items.findIndex((c) => c.id === id)
  const link = (c: Contact | undefined) => c && `/contacts/${c.id}${search}`
  const prev = link(i > 0 ? items[i - 1] : undefined)
  const next = link(i >= 0 ? items[i + 1] : undefined)
  const actions: PageAction[] = [
    ...(prev
      ? [{ id: "person-previous", label: t`Previous person`, keys: SHORTCUTS.previous, run: () => void navigate(prev) }]
      : []),
    ...(next
      ? [{ id: "person-next", label: t`Next person`, keys: SHORTCUTS.next, run: () => void navigate(next) }]
      : []),
  ]
  return { prev, next, actions }
}

function Step({ to, label, keys: key, next }: { to?: string; label: string; keys: string; next?: boolean }) {
  const Icon = next ? ChevronRightIcon : ChevronLeftIcon
  return (
    <LinkButton
      variant="outline"
      size="icon"
      to={to ?? ""}
      aria-label={label}
      title={`${label} (${key})`}
      aria-disabled={!to || undefined}
      className={to ? undefined : "pointer-events-none opacity-50"}
    >
      <Icon className="rtl:rotate-180" />
    </LinkButton>
  )
}

function Person({ contact, search }: { contact: Contact; search: string }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const { canManage } = useSession()
  const name = usePersonName()(contact)
  const [dialog, setDialog] = useState<PersonDialog | null>(null)
  const write = `/inbox?new=conversation&contact=${contact.id}`
  const { actions, unblock } = usePersonActions(contact, name, setDialog)
  const near = useNeighbours(contact.id, search)
  const consent = useConsentRecords(contact.id)
  const close = () => setDialog(null)
  const more: PageAction[] = [
    { id: "person-activity", label: t`Activity`, run: () => setDialog("activity") },
    ...(canManage
      ? (["csv", "json"] as const).map((format) => ({
          id: `person-consent-${format}`,
          label: `${t`Consent records`} (${format.toUpperCase()})`,
          run: () => !consent.isPending && consent.mutate(format),
        }))
      : []),
  ]
  usePageActions({
    title: name,
    actions: [
      { id: "person-write", label: t`New conversation`, keys: SHORTCUTS.newMail, run: () => void navigate(write) },
      ...near.actions,
      ...actions,
    ],
  })
  return (
    <Page
      crumbs={{
        trail: [{ label: <Trans>People</Trans>, to: `/contacts${search}` }],
        name,
        badges: <Badges contact={contact} />,
      }}
      title={
        <>
          <PersonAvatar name={name} size="lg" />
          <span className="min-w-0">{name}</span>
        </>
      }
      meta={<PersonMeta contact={contact} />}
      page="Contact"
      actions={
        <>
          {(near.prev || near.next) && (
            <>
              <Step to={near.prev} label={t`Previous person`} keys={SHORTCUTS.previous} />
              <Step to={near.next} label={t`Next person`} keys={SHORTCUTS.next} next />
            </>
          )}
          <ActionMenu
            outline
            keys={!dialog}
            groups={[actions.filter((a) => !a.destructive), more, actions.filter((a) => a.destructive)]}
          />
          <LinkButton to={write}>
            <MailIcon data-icon="inline-start" />
            <Trans>New conversation</Trans>
          </LinkButton>
        </>
      }
      aside={
        <>
          <PersonFacts contact={contact} />
          <PersonProduct contact={contact} />
          <PersonTotals contact={contact} />
        </>
      }
    >
      {contact.blocked && (
        <div className="y-note y-ba">
          <BanIcon aria-hidden className="y-i mt-0.5" size={16} />
          <p>
            <Trans>Blocked. Their mail is refused and nothing new reaches the inbox.</Trans>{" "}
            <button type="button" className="y-lk" onClick={unblock}>
              <Trans>Unblock</Trans>
            </button>
          </p>
        </div>
      )}
      <PersonConversations contact={contact} />
      <PersonNotes contactId={contact.id} />
      <PersonLists contactId={contact.id} />
      <Suspense fallback={null}>
        {dialog === "edit" && <EditPersonDialog contact={contact} onClose={close} />}
        {dialog === "tags" && <PersonTagsDialog contactId={contact.id} onClose={close} />}
        {dialog === "merge" && <MergeDialog target={contact} onClose={close} />}
        {dialog === "export" && <DataExportDialog contactId={contact.id} onClose={close} />}
        {dialog === "delete" && <DeletePersonDialog id={contact.id} name={name} onClose={close} />}
        {dialog === "activity" && <PersonActivityDrawer contact={contact} onClose={close} />}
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
