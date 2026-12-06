import { Trans } from "@lingui/react/macro"
import { ImageIcon } from "lucide-react"
import { lazy, Suspense, useState } from "react"
import { Link } from "react-router"

import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldTitle } from "@/components/ui/field"
import { useBroadcasts } from "@/features/broadcasts/broadcastQueries"
import { BroadcastState } from "@/features/broadcasts/BroadcastState"
import { broadcastLink } from "@/features/broadcasts/link"
import { LabelPicker } from "@/features/changelog/LabelPicker"
import type { useEntryMutations } from "@/features/changelog/queries"
import { useGo } from "@/features/public/useGo"
import { SlugField } from "@/features/public/writing/SlugField"
import type { Writing } from "@/features/public/writing/useWriting"
import type { Changelog, ChangelogEntry, ChangelogEntryTranslation } from "@/lib/api"

const ImageLibrary = lazy(async () => {
  await import("@/features/designs/i18n")
  return { default: (await import("@/features/designs/designer/ImageLibrary")).ImageLibrary }
})

function Mailed({ changelog, entry }: { changelog: Changelog; entry: ChangelogEntry }) {
  const { at } = useGo()
  const broadcasts = useBroadcasts(changelog.inbox_id)
  const mine = broadcasts.data?.pages.flatMap((p) => p.items).filter((b) => b.changelog_entry_id === entry.id) ?? []
  if (mine.length === 0) return null
  return (
    <Field>
      <FieldTitle>
        <Trans>Mailed to subscribers</Trans>
      </FieldTitle>
      <ul className="flex flex-col gap-2 text-sm">
        {mine.map((b) => (
          <li key={b.id} className="flex items-center gap-2">
            <Link to={at(broadcastLink(b.id))} className="truncate underline underline-offset-4">
              {b.name}
            </Link>
            <BroadcastState b={b} />
          </li>
        ))}
      </ul>
    </Field>
  )
}

export function EntryDetails({
  changelog,
  entry,
  w,
  update,
  mails,
}: {
  changelog: Changelog
  entry: ChangelogEntry
  w: Writing<ChangelogEntryTranslation>
  update: ReturnType<typeof useEntryMutations>["update"]
  mails: boolean
}) {
  const [picking, setPicking] = useState(false)
  const locked = w.readOnly || (!changelog.can_publish && entry.state !== "draft")
  return (
    <FieldGroup>
      <Field>
        <FieldTitle>
          <Trans>Labels</Trans>
        </FieldTitle>
        <LabelPicker
          value={entry.labels}
          disabled={locked || update.isPending}
          onChange={(labels) => update.mutate({ labels })}
        />
        {locked && !w.readOnly && (
          <FieldDescription>
            <Trans>A member who may publish changes the labels of a published post.</Trans>
          </FieldDescription>
        )}
      </Field>
      <Field>
        <FieldTitle>
          <Trans>Picture</Trans>
        </FieldTitle>
        {entry.image && (
          <img
            src={entry.image.url}
            alt={entry.image.filename}
            className="aspect-video rounded-lg border object-cover"
          />
        )}
        <div className="flex gap-2">
          <Button variant="outline" disabled={locked} onClick={() => setPicking(true)}>
            <ImageIcon data-icon="inline-start" />
            {entry.image ? <Trans>Change</Trans> : <Trans>Choose a picture</Trans>}
          </Button>
          {entry.image && (
            <Button variant="ghost" disabled={locked} onClick={() => update.mutate({ image_id: null })}>
              <Trans>Remove</Trans>
            </Button>
          )}
        </div>
      </Field>
      <SlugField w={w} />
      {mails && <Mailed changelog={changelog} entry={entry} />}
      {picking && (
        <Suspense fallback={null}>
          <ImageLibrary
            onPick={(image) => {
              setPicking(false)
              update.mutate({ image_id: image.id })
            }}
            onClose={() => setPicking(false)}
            finalFocus={() => true}
          />
        </Suspense>
      )}
    </FieldGroup>
  )
}
