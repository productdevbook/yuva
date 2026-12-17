import { Trans } from "@lingui/react/macro"
import { GlobeIcon, ImageIcon, MailIcon, MessageCircleIcon } from "lucide-react"
import { Suspense, useState } from "react"
import { Link } from "@hamur/adapter-react"

import { Side } from "@/components/Side"
import { Button } from "@/components/ui/button"
import { useBroadcasts } from "@/features/broadcasts/broadcastQueries"
import { BroadcastState } from "@/features/broadcasts/BroadcastState"
import { broadcastLink } from "@/features/broadcasts/link"
import { LabelPicker } from "@/features/changelog/LabelPicker"
import type { useEntryMutations } from "@/features/changelog/queries"
import { useGo } from "@/features/public/useGo"
import { Languages } from "@/features/public/writing/Languages"
import { SlugField } from "@/features/public/writing/SlugField"
import type { Writing } from "@/features/public/writing/useWriting"
import type { Changelog, ChangelogEntry, ChangelogEntryTranslation } from "@/lib/api"
import { lazy } from "@/lib/lazy"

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
  )
}

export function EntryDetails({
  changelog,
  entry,
  w,
  update,
  mails,
  publish,
  locale,
  onLocale,
  onMail,
}: {
  changelog: Changelog
  entry: ChangelogEntry
  w: Writing<ChangelogEntryTranslation>
  update: ReturnType<typeof useEntryMutations>["update"]
  mails: boolean
  publish: React.ReactNode
  locale: string
  onLocale: (locale: string) => void
  onMail: () => void
}) {
  const [picking, setPicking] = useState(false)
  const locked = w.readOnly || (!changelog.can_publish && entry.state !== "draft")
  const row = "flex items-center gap-2 [&_svg]:size-4 [&_svg]:text-muted-foreground"
  return (
    <>
      {publish}
      <Side title={<Trans>Labels</Trans>}>
        <LabelPicker
          value={entry.labels}
          disabled={locked || update.isPending}
          onChange={(labels) => update.mutate({ labels })}
        />
        <p className="text-xs text-muted-foreground">
          {locked && !w.readOnly ? (
            <Trans>A member who may publish changes the labels of a published post.</Trans>
          ) : (
            <Trans>One to three labels.</Trans>
          )}
        </p>
      </Side>
      <Side title={<Trans>Picture</Trans>}>
        {entry.image && (
          <span className="flex items-center gap-3">
            <img
              src={entry.image.url}
              alt={entry.image.filename}
              className="aspect-video w-24 rounded-md border object-cover"
            />
            <span className="min-w-0 truncate text-xs text-muted-foreground">{entry.image.filename}</span>
          </span>
        )}
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={locked} onClick={() => setPicking(true)}>
            <ImageIcon data-icon="inline-start" />
            {entry.image ? <Trans>Change</Trans> : <Trans>Choose a picture</Trans>}
          </Button>
          {entry.image && (
            <Button variant="ghost" size="sm" disabled={locked} onClick={() => update.mutate({ image_id: null })}>
              <Trans>Remove</Trans>
            </Button>
          )}
        </div>
      </Side>
      <Side title={<Trans>Address</Trans>}>
        <SlugField w={w} />
      </Side>
      {changelog.locales.length > 1 && (
        <Languages page={changelog} texts={entry.translations} locale={locale} onLocale={onLocale} />
      )}
      <Side title={<Trans>Audience</Trans>}>
        <p className={row}>
          <GlobeIcon />
          <span className="flex-1">
            <Trans>Public page</Trans>
          </span>
          <span className="text-xs text-muted-foreground">
            <Trans>everyone</Trans>
          </span>
        </p>
        <p className={row}>
          <MessageCircleIcon />
          <span className="flex-1">
            <Trans>Web chat and apps</Trans>
          </span>
          <span className="text-xs text-muted-foreground">
            <Trans>shown as new</Trans>
          </span>
        </p>
      </Side>
      {mails && (
        <Side title={<Trans>E-mail</Trans>}>
          <Mailed changelog={changelog} entry={entry} />
          <Button variant="outline" size="sm" className="self-start" onClick={onMail}>
            <MailIcon data-icon="inline-start" />
            <Trans>Mail this to subscribers</Trans>
          </Button>
          <p className="text-xs text-muted-foreground">
            <Trans>Makes a draft broadcast from the post; nothing is sent before you review it.</Trans>
          </p>
        </Side>
      )}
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
    </>
  )
}
