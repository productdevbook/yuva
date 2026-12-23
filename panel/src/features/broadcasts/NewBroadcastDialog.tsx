import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { ProductMark } from "@/components/ProductMark"
import { RadioCards } from "@/components/RadioCards"
import { SubmitRow } from "@/components/SubmitRow"
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldTitle } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useCreateBroadcast } from "@/features/broadcasts/broadcastQueries"
import { useLists } from "@/features/broadcasts/listQueries"
import { broadcastLink } from "@/features/broadcasts/link"
import { ListChecks } from "@/features/broadcasts/ListChecks"
import { useNumber } from "@/features/broadcasts/numbers"
import { useReadySender } from "@/features/broadcasts/sender"
import { BasisChoice } from "@/features/broadcasts/TriggerFields"
import { useScoped } from "@/features/broadcasts/useScoped"
import type { BroadcastBasis, Inbox } from "@/lib/api"
import { useProductInbox } from "@/lib/products"
import { useInboxes } from "@/lib/workspace"

const DAY = 1440

function MainList({ inbox }: { inbox: string }) {
  const num = useNumber()
  const first = useLists(inbox, false).data?.pages[0]?.items[0]
  if (!first) return <Trans>No list yet</Trans>
  const subscribed = num(first.counts.subscribed)
  return (
    <>
      {first.name} · <Trans>{subscribed} subscribed</Trans>
    </>
  )
}

function ProductName({ inbox }: { inbox: Inbox }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <ProductMark inbox={inbox} size="sm" />
      <span className="truncate">{inbox.name}</span>
    </span>
  )
}

export function NewBroadcastDialog({
  triggered = false,
  list,
  onClose,
}: {
  triggered?: boolean
  list?: { id: string; inbox_id: string }
  onClose: () => void
}) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const at = useScoped()
  const inboxes = useInboxes().data ?? []
  const scope = useProductInbox()
  const [picked, setPicked] = useState(list?.inbox_id ?? "")
  const inbox = picked || scope || (inboxes[0]?.id ?? "")
  const [name, setName] = useState("")
  const [basis, setBasis] = useState<BroadcastBasis>(list ? "marketing" : "service")
  const [lists, setLists] = useState<string[]>(list ? [list.id] : [])
  const sender = useReadySender(inbox)
  const create = useCreateBroadcast()
  const marketing = triggered && basis === "marketing"
  const inboxName = inboxes.find((i) => i.id === inbox)?.name ?? ""
  return (
    <PanelDialog
      title={triggered ? <Trans>New triggered e-mail</Trans> : <Trans>New broadcast</Trans>}
      description={triggered && <Trans>It stays a draft until you start it. Replies come to the inbox you pick.</Trans>}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          create.mutate(
            {
              inbox_id: inbox,
              name: name.trim(),
              channel_id: sender?.id,
              ...(triggered
                ? {
                    kind: "triggered" as const,
                    trigger: list
                      ? { event: "subscribed" as const, list_id: list.id, delay_minutes: DAY, basis }
                      : { event: "contact_identified" as const, delay_minutes: DAY, basis },
                    audience: { list_ids: marketing ? lists : [], conditions: [], rules: [], locales: [] },
                  }
                : list
                  ? { audience: { list_ids: [list.id], conditions: [], rules: [], locales: [] } }
                  : {}),
            },
            { onSuccess: (b) => void navigate(at(broadcastLink(b.id))) }
          )
        }}
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="new-broadcast-name">
              <Trans>Name of the broadcast</Trans>
            </FieldLabel>
            <Input
              id="new-broadcast-name"
              autoFocus
              maxLength={200}
              value={name}
              placeholder={triggered ? t`Welcome mail` : t`e.g. February newsletter`}
              onChange={(e) => setName(e.target.value)}
            />
            <FieldDescription>
              <Trans>Only your team sees it. Recipients see the subject.</Trans>
            </FieldDescription>
          </Field>
          {inboxes.length > 1 && !list && (
            <Field>
              <FieldTitle>
                <Trans>For which product?</Trans>
              </FieldTitle>
              <RadioCards
                id="new-broadcast-inbox"
                label={t`For which product?`}
                value={inbox}
                options={inboxes.map((i) => ({
                  value: i.id,
                  title: <ProductName inbox={i} />,
                  hint: <MainList inbox={i.id} />,
                }))}
                onChange={(id) => {
                  setPicked(id)
                  setLists([])
                }}
              />
            </Field>
          )}
          {triggered && (
            <Field>
              <FieldTitle>
                <Trans>Why they get this mail</Trans>
              </FieldTitle>
              <BasisChoice value={basis} onChange={setBasis} inboxName={inboxName} />
            </Field>
          )}
          {marketing && (
            <ListChecks
              inboxId={inbox}
              value={lists}
              hint={<Trans>Only people subscribed to one of these lists get the mail. Fixed after the draft.</Trans>}
              onChange={setLists}
            />
          )}
        </FieldGroup>
        <ErrorAlert error={create.error} />
        <SubmitRow
          submit={triggered ? <Trans>Create draft</Trans> : <Trans>Open draft</Trans>}
          start={
            !triggered && (
              <span className="me-auto text-[13px] text-ink-quiet">
                <Trans>It opens as a draft; nobody gets it until you send it.</Trans>
              </span>
            )
          }
          busy={create.isPending}
          ready={!!name.trim() && !!inbox && (!marketing || lists.length > 0)}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}
