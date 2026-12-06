import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { PanelDialog } from "@/components/PanelDialog"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Spinner } from "@/components/ui/spinner"
import { SubmitRow } from "@/components/SubmitRow"
import { Input } from "@/components/ui/input"
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item"
import { attrValue } from "@/features/contact/entries"
import { usePersonName } from "@/features/contact/name"
import { useContactConversationCount, useContactSearch, useMergeContact } from "@/features/contact/queries"
import { useDebounced } from "@/hooks/use-debounced"
import type { Contact } from "@/lib/api"
import { toast } from "@/lib/toast"
import { useInboxes } from "@/lib/workspace"

function Picker({ exclude, onPick }: { exclude: string; onPick: (c: Contact) => void }) {
  const { t } = useLingui()
  const nameOf = usePersonName()
  const [text, setText] = useState("")
  const found = useContactSearch(useDebounced(text.trim(), 200), true)
  const people = (found.data ?? []).filter((c) => c.id !== exclude)
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t`Search by name, e-mail or id`}
        aria-label={t`Search people`}
      />
      <ErrorAlert error={found.error} />
      <ItemGroup className="max-h-72 gap-0! overflow-y-auto">
        {people.map((c) => {
          const name = nameOf(c)
          return (
            <Item
              key={c.id}
              size="xs"
              className="text-start"
              render={<button type="button" onClick={() => onPick(c)} />}
            >
              <ItemMedia>
                <PersonAvatar name={name} size="sm" />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>{name}</ItemTitle>
                {c.emails[0] && c.emails[0] !== name && <ItemDescription>{c.emails[0]}</ItemDescription>}
              </ItemContent>
            </Item>
          )
        })}
      </ItemGroup>
    </div>
  )
}

function Moves({ source, target }: { source: Contact; target: Contact }) {
  const { t } = useLingui()
  const inboxes = useInboxes().data
  const conversations = useContactConversationCount(source.id)
  const count = conversations.data?.count ?? 0
  const emails = source.emails.filter((e) => !target.emails.includes(e))
  const attributes = Object.entries(source.attributes)
  const kept = attributes.filter(([key]) => key in target.attributes)
  const counted = conversations.isPending ? (
    <Spinner />
  ) : conversations.data?.more ? (
    <Trans>More than {count}</Trans>
  ) : (
    <Plural value={count} _0="None" one="#" other="#" />
  )
  const value = (key: string, v: unknown) => {
    const shown = attrValue(v)
    return key in target.attributes ? <s className="text-muted-foreground">{shown}</s> : shown
  }
  const rows: [string, React.ReactNode][] = [
    [t`Conversations`, counted],
    ...(emails.length > 0 ? [[t`E-mail`, emails.join(", ")] as [string, string]] : []),
    ...source.external_ids.map((x): [string, string] => [
      inboxes?.find((i) => i.id === x.inbox_id)?.name ?? t`User id`,
      x.external_id,
    ]),
    ...attributes.map(([key, v]): [string, React.ReactNode] => [key, value(key, v)]),
  ]
  return (
    <div className="flex max-h-80 flex-col gap-3 overflow-y-auto rounded-lg bg-muted/50 p-3">
      <Facts rows={rows} />
      {kept.length > 0 && (
        <p className="text-sm text-muted-foreground">
          <Trans>Struck-out values are not taken over, because there is already a value.</Trans>
        </p>
      )}
    </div>
  )
}

export function MergeDialog({ target, from, onClose }: { target: Contact; from?: Contact; onClose: () => void }) {
  const { t } = useLingui()
  const nameOf = usePersonName()
  const [source, setSource] = useState(from)
  const merge = useMergeContact(target.id)
  const kept = nameOf(target)
  const gone = source ? nameOf(source) : ""
  return (
    <PanelDialog
      title={<Trans>Merge into {kept}</Trans>}
      description={
        source ? (
          <Trans>
            All of this moves from {gone} to {kept}, and {gone} is deleted. This cannot be undone.
          </Trans>
        ) : (
          <Trans>Pick the other entry for the same person.</Trans>
        )
      }
      onClose={onClose}
    >
      {source ? (
        <form
          className="flex min-w-0 flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            merge.mutate(source.id, {
              onSuccess: () => {
                toast(t`Merged`)
                onClose()
              },
            })
          }}
        >
          <Moves source={source} target={target} />
          <ErrorAlert error={merge.error} />
          <SubmitRow
            destructive
            submit={<Trans>Merge</Trans>}
            busy={merge.isPending}
            onCancel={() => (from ? onClose() : setSource(undefined))}
          />
        </form>
      ) : (
        <Picker exclude={target.id} onPick={setSource} />
      )}
    </PanelDialog>
  )
}
