import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon, XIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Field, FieldError } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup } from "@/components/ui/item"
import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/Section"
import { useParticipantActions, useParticipants } from "@/features/conversation/queries"
import type { ConversationParticipant } from "@/lib/api"
import { parseAddresses } from "@/lib/senders"

function Participant({
  p,
  busy,
  onAdd,
  onRemove,
}: {
  p: ConversationParticipant
  busy: boolean
  onAdd: () => void
  onRemove: () => void
}) {
  const { t } = useLingui()
  const { email } = p
  return (
    <Item size="xs" className="px-0" role="listitem">
      <ItemContent className="min-w-0">
        <span className="truncate" title={email}>
          {p.name || email}
        </span>
        {p.name && <span className="truncate text-muted-foreground">{email}</span>}
        {p.status === "suggested" && (
          <ItemDescription>
            <Trans>Not included: the sender is not verified</Trans>
          </ItemDescription>
        )}
        {p.role === "forwarded" && (
          <ItemDescription>
            <Trans>Forwarded: answered a forward, not copied on replies</Trans>
          </ItemDescription>
        )}
      </ItemContent>
      <ItemActions>
        {p.status === "suggested" ? (
          <Button variant="outline" size="xs" onClick={onAdd} disabled={busy} aria-label={t`Add ${email}`}>
            <Trans>Add</Trans>
          </Button>
        ) : (
          <Button variant="ghost" size="icon-xs" onClick={onRemove} disabled={busy} aria-label={t`Remove ${email}`}>
            <XIcon />
          </Button>
        )}
      </ItemActions>
    </Item>
  )
}

export function Participants() {
  const { t } = useLingui()
  const { c } = useCurrent()
  const list = useParticipants(c.id)
  const { add, remove } = useParticipantActions(c.id)
  const [text, setText] = useState("")
  const [invalid, setInvalid] = useState(false)
  const items = (list.data?.items ?? []).filter((p) => p.status === "active" || p.status === "suggested")
  const busy = add.isPending || remove.isPending
  const submit = () => {
    const { valid, invalid: bad } = parseAddresses(text)
    const ok = valid.length === 1 && bad.length === 0
    setInvalid(!ok)
    if (ok) add.mutate(valid[0], { onSuccess: () => setText("") })
  }
  return (
    <Section title={<Trans>Participants</Trans>}>
      {items.length > 0 && (
        <ItemGroup className="gap-0!">
          {items.map((p) => (
            <Participant
              key={p.email}
              p={p}
              busy={busy}
              onAdd={() => add.mutate(p.email)}
              onRemove={() => remove.mutate(p.email)}
            />
          ))}
        </ItemGroup>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <Field data-invalid={invalid || undefined}>
          <InputGroup>
            <InputGroupInput
              type="text"
              inputMode="email"
              name="participant"
              autoComplete="off"
              value={text}
              onChange={(e) => {
                setText(e.target.value)
                setInvalid(false)
              }}
              placeholder={t`Add an address`}
              aria-label={t`Add a participant by e-mail address`}
              aria-invalid={invalid || undefined}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                type="submit"
                size="icon-xs"
                disabled={!text.trim() || busy}
                aria-label={t`Add participant`}
              >
                <PlusIcon />
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          {invalid && (
            <FieldError>
              <Trans>Enter one valid e-mail address.</Trans>
            </FieldError>
          )}
        </Field>
      </form>
      <ErrorAlert error={list.error ?? add.error ?? remove.error} />
    </Section>
  )
}
