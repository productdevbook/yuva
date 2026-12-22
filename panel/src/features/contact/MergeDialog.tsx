import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Input } from "@/components/ui/input"
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item"
import { usePersonName } from "@/features/contact/name"
import { useContactSearch } from "@/features/contact/queries"
import { useDebounced } from "@/hooks/use-debounced"
import type { Contact } from "@/lib/api"

export function PersonPicker({ exclude, onPick }: { exclude?: string; onPick: (c: Contact) => void }) {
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

export function MergeDialog({ target, onClose }: { target: Contact; onClose: () => void }) {
  const { navigate } = useRouter()
  const kept = usePersonName()(target)
  return (
    <PanelDialog
      title={<Trans>Merge into {kept}</Trans>}
      description={<Trans>Pick the other entry for the same person.</Trans>}
      onClose={onClose}
    >
      <PersonPicker exclude={target.id} onPick={(c) => void navigate(`/contacts/${target.id}/merge/${c.id}`)} />
    </PanelDialog>
  )
}
