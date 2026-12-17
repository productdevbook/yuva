import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { MailWarningIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { Facts } from "@/components/Facts"
import { SaveForm } from "@/components/SaveForm"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useArchiveList, useDeleteList, useInboxChannels, useSender } from "@/features/broadcasts/listQueries"
import { ListSender, NameFields, RuleFields, type Rules } from "@/features/broadcasts/lists/ListFields"
import { canSend, nameTaken, usePatchList } from "@/features/broadcasts/lists/queries"
import type { MailingList } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { formatShort } from "@/lib/format"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

type Draft = { name: string; description: string; channel_id: string } & Rules

function valuesOf(list: MailingList): Draft {
  const { name, description, double_opt_in, commercial, welcome } = list
  return {
    name,
    description,
    channel_id: list.channel_id ?? "",
    double_opt_in,
    public: list.public,
    commercial,
    welcome,
  }
}

function ListFacts({ list }: { list: MailingList }) {
  const { t, i18n } = useLingui()
  const from = useSender(list.inbox_id, list.channel_id)
  const yes = (on: boolean) => (on ? t`Yes` : t`No`)
  return (
    <Facts
      rows={[
        [t`Sender`, from || t`No sender yet`],
        [t`Public`, yes(list.public)],
        [t`Double opt-in`, yes(list.double_opt_in)],
        [t`Marketing content`, yes(list.commercial)],
        [t`Welcome receipt`, yes(list.welcome)],
        [t`Created`, formatShort(list.created_at, i18n.locale)],
      ]}
    />
  )
}

function ListForm({ list }: { list: MailingList }) {
  const { t } = useLingui()
  const patch = usePatchList(list)
  const saved = valuesOf(list)
  const [edits, setEdits] = useState<Partial<Draft>>({})
  const draft = { ...saved, ...edits }
  const clean = { ...draft, name: draft.name.trim(), description: draft.description.trim() }
  const changed = (Object.keys(saved) as (keyof Draft)[]).filter((k) => clean[k] !== saved[k])
  const channels = useInboxChannels(list.inbox_id).data
  const sender = channels?.find((c) => c.id === draft.channel_id)
  const taken = nameTaken(patch.error)
  const edit = (p: Partial<Draft>) => {
    patch.reset()
    setEdits({ ...edits, ...p })
  }
  return (
    <SaveForm
      changed={changed.length > 0}
      ready={!!clean.name}
      saving={patch.isPending}
      error={taken ? null : patch.error}
      onSave={() =>
        patch.mutate(
          {
            ...Object.fromEntries(changed.map((k) => [k, clean[k]])),
            ...(changed.includes("channel_id") ? { channel_id: clean.channel_id || null } : {}),
          },
          {
            onSuccess: () => {
              setEdits({})
              toast(t`Saved`)
            },
          }
        )
      }
    >
      <NameFields name={draft.name} description={draft.description} taken={taken} onChange={edit} />
      {channels && !(sender && canSend(sender)) && (
        <Alert>
          <MailWarningIcon className="text-warn" />
          <AlertDescription>
            <p>
              <Trans>
                This list has no e-mail channel that can send. Until it has one, forms send no confirmation mail, new
                form subscribers stay waiting for confirmation and nobody gets a welcome mail. Pick an e-mail channel
                with an SMTP account below, or add the SMTP account in the inbox settings.
              </Trans>
            </p>
            <Link to={`/settings/inboxes/${list.inbox_id}`}>
              <Trans>Open the inbox settings</Trans>
            </Link>
          </AlertDescription>
        </Alert>
      )}
      <ListSender inboxId={list.inbox_id} value={draft.channel_id} onChange={(id) => edit({ channel_id: id })} />
      <RuleFields values={draft} onChange={edit} />
    </SaveForm>
  )
}

export function ListSettings({ list }: { list: MailingList }) {
  const { canManage } = useSession()
  return <div className="max-w-160">{canManage ? <ListForm list={list} /> : <ListFacts list={list} />}</div>
}

export function useListRemoval(list: MailingList | undefined, onDeleted: () => void) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const archive = useArchiveList(list?.id ?? "")
  const remove = useDeleteList()
  const [confirm, dialog] = useConfirm()
  const onError = (e: unknown) => toast(errorText(e))
  const toggleArchive = () =>
    list &&
    archive.mutate(!list.archived_at, {
      onSuccess: (l) => toast(l.archived_at ? t`List archived` : t`List restored`),
      onError,
    })
  const askDelete = () => {
    if (!list) return
    const people = list.counts.subscribed + list.counts.pending + list.counts.unsubscribed
    confirm({
      title: <Trans>Delete {list.name}?</Trans>,
      description: (
        <>
          <Plural
            value={people}
            one="Its # subscription and its consent record are deleted."
            other="Its # subscriptions and their consent records are deleted."
          />{" "}
          <Trans>
            People who had unsubscribed are remembered as opted out, so nobody on the team can add them again.
          </Trans>{" "}
          <Trans>Archive the list instead to keep the records.</Trans>
        </>
      ),
      confirm: <Trans>Delete list</Trans>,
      run: () =>
        remove.mutate(list.id, {
          onSuccess: () => {
            toast(t`List deleted`)
            onDeleted()
          },
          onError,
        }),
    })
  }
  return { toggleArchive, archiving: archive.isPending, askDelete, dialog }
}
