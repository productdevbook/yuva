import { Trans } from "@lingui/react/macro"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { PickSelect } from "@/components/PickSelect"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import { broadcastLink } from "@/features/broadcasts/link"
import { useInboxChannels, useLists } from "@/features/broadcasts/listQueries"
import { senderState } from "@/features/broadcasts/sender"
import { useEntryMutations } from "@/features/changelog/queries"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { usePublicError } from "@/features/public/errors"
import { useGo } from "@/features/public/useGo"
import type { Changelog, ChangelogEntry } from "@/lib/api"
import { useLanguageName } from "@/lib/format"

const MAX_LISTS = 10

export function MailEntry({
  changelog,
  entry,
  locale,
  onClose,
}: {
  changelog: Changelog
  entry: ChangelogEntry
  locale: string
  onClose: () => void
}) {
  const { navigate } = useRouter()
  const { at } = useGo()
  const languageName = useLanguageName()
  const errorText = usePublicError()
  const m = useEntryMutations(changelog.id, entry.id)
  const lists = useLists(changelog.inbox_id, false)
  const senders = (useInboxChannels(changelog.inbox_id).data ?? []).filter(
    (c) => c.kind === "email" && senderState(c) === "ready"
  )
  const mailable = (lists.data?.pages.flatMap((p) => p.items) ?? []).filter((l) => l.kind === "list")
  const published = entry.translations.filter((x) => x.published).map((x) => x.locale)
  const [language, setLanguage] = useState(published.includes(locale) ? locale : (published[0] ?? locale))
  const [chosen, setChosen] = useState<string[]>([])
  const [channel, setChannel] = useState("")
  const sender = channel || senders[0]?.id || ""
  return (
    <LinkForm
      title={<Trans>Mail this to subscribers</Trans>}
      description={<Trans>Makes a draft broadcast and opens it. Nothing is sent until you review it.</Trans>}
      submit={<Trans>Create draft broadcast</Trans>}
      ready={chosen.length > 0 && published.length > 0}
      busy={m.broadcast.isPending}
      error={errorText(m.broadcast.error)}
      onClose={onClose}
      onSubmit={() =>
        m.broadcast.mutate(
          { locale: language, list_ids: chosen, channel_id: sender || undefined },
          { onSuccess: (b) => void navigate(at(broadcastLink(b.id))) }
        )
      }
    >
      <FieldSet>
        <FieldLegend variant="label">
          <Trans>Lists</Trans>
        </FieldLegend>
        {lists.isPending ? (
          <Skeleton className="h-16 w-full" />
        ) : mailable.length === 0 ? (
          <FieldDescription>
            <Trans>This product has no mailing list yet. Create one under Campaigns.</Trans>
          </FieldDescription>
        ) : (
          <FieldGroup data-slot="checkbox-group" className="max-h-56 gap-3 overflow-y-auto">
            {mailable.map((l) => {
              const subscribed = l.counts.subscribed
              const on = chosen.includes(l.id)
              return (
                <Field key={l.id} orientation="horizontal">
                  <Checkbox
                    id={`list-${l.id}`}
                    checked={on}
                    disabled={!on && chosen.length >= MAX_LISTS}
                    onCheckedChange={() => setChosen(on ? chosen.filter((x) => x !== l.id) : [...chosen, l.id])}
                  />
                  <FieldLabel htmlFor={`list-${l.id}`}>{l.name}</FieldLabel>
                  <span className="text-muted-foreground">
                    <Trans>Subscribed: {subscribed}</Trans>
                  </span>
                </Field>
              )
            })}
          </FieldGroup>
        )}
      </FieldSet>
      {published.length > 1 && (
        <LinkField id="mail-locale" label={<Trans>Language</Trans>}>
          <PickSelect
            id="mail-locale"
            value={language}
            options={published.map((l) => [l, languageName(l)])}
            onChange={setLanguage}
          />
        </LinkField>
      )}
      {senders.length > 1 && (
        <LinkField id="mail-channel" label={<Trans>Send through</Trans>}>
          <PickSelect
            id="mail-channel"
            value={sender}
            options={senders.map((c) => [c.id, c.name])}
            onChange={setChannel}
          />
        </LinkField>
      )}
    </LinkForm>
  )
}
