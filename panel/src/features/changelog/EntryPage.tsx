import "@/features/changelog/i18n"

import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useRoute } from "@hamur/adapter-react"

import { PickTimeDialog } from "@/components/SendLater"
import { EntryDetails } from "@/features/changelog/EntryDetails"
import { EntryNotices } from "@/features/changelog/EntryNotices"
import { EntryPublish } from "@/features/changelog/EntryPublish"
import { MailEntry } from "@/features/changelog/MailEntry"
import {
  useChangelogs,
  useEntry,
  useEntryMutations,
  useRenderedMarkdown,
  useUploadEntryImage,
} from "@/features/changelog/queries"
import { EntryState } from "@/features/changelog/text"
import { ChangelogPreview } from "@/features/changelog/ChangelogPreview"
import { useGo } from "@/features/public/useGo"
import { languageFor } from "@/features/public/writing/language"
import { Opening } from "@/features/public/writing/Opening"
import { RenderedText } from "@/features/public/writing/ReadText"
import { TextState } from "@/features/public/writing/states"
import { useWriting } from "@/features/public/writing/useWriting"
import { WritingPage } from "@/features/public/writing/WritingPage"
import { useAddress } from "@/hooks/use-address"
import { useDebounced } from "@/hooks/use-debounced"
import type { Changelog, ChangelogEntry } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDateTime, useLanguageName } from "@/lib/format"
import type { PageAction } from "@/lib/pageActions"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

function Preview({ title, body }: { title: string; body: string }) {
  const { t } = useLingui()
  return (
    <RenderedText title={title} query={useRenderedMarkdown(useDebounced(body, 700))} label={t`Preview of the post`} />
  )
}

function Editor({
  changelog,
  entry,
  locale,
  onLocale,
  onBack,
}: {
  changelog: Changelog
  entry: ChangelogEntry
  locale: string
  onLocale: (l: string) => void
  onBack: () => void
}) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const language = useLanguageName()
  const m = useEntryMutations(changelog.id, entry.id)
  const upload = useUploadEntryImage(changelog.id)
  const [confirm, dialog] = useConfirm()
  const [open, setOpen] = useState<"schedule" | "mail" | "preview" | null>(null)
  const text = entry.translations.find((x) => x.locale === locale)
  const may = changelog.can_publish
  const scheduled = entry.state === "scheduled"
  const isPublic = entry.state === "published"
  const readOnly = !may && scheduled
  const w = useWriting({
    text,
    readOnly,
    write: ({ title, body, slug }, base_version) =>
      m.save.mutateAsync({ locale, base_version, title, body, slug: slug || undefined }),
  })
  const textState = !text ? "draft" : text.state === "published" && w.dirty ? "changed" : text.state
  const publish = async () => {
    const res = await w.save()
    if (!res) return
    if (!may) {
      toast(t`Draft submitted. An owner or admin can publish it.`)
      return onBack()
    }
    m.publish.mutate(isPublic ? { locale, base_version: res.version } : {}, {
      onSuccess: () => toast(t`Published`),
      onError: w.fail,
    })
  }
  const schedule = async (at: Date) => {
    const res = await w.save()
    if (w.dirty && !res) return
    m.schedule.mutate(at.toISOString(), { onSuccess: () => toast(t`Scheduled`) })
  }
  const unschedule = () => m.unschedule.mutate()
  const switchTo = async (l: string) => {
    if (l === locale) return
    await w.save()
    if (!w.unsaved()) onLocale(l)
  }
  const unpublish = () =>
    confirm({
      title: <Trans>Unpublish this post?</Trans>,
      description: <Trans>It disappears from the public page, the feed and the widget. The drafts stay.</Trans>,
      confirm: <Trans>Unpublish</Trans>,
      run: () => m.unpublish.mutate(undefined, { onSuccess: () => toast(t`Unpublished`) }),
    })
  const removeText = () => {
    const name = language(locale)
    confirm({
      title: <Trans>Delete the {name} translation?</Trans>,
      description: <Trans>Its draft is deleted. The other languages stay.</Trans>,
      confirm: <Trans>Delete translation</Trans>,
      run: () =>
        m.removeTranslation.mutate(locale, {
          onSuccess: () => {
            w.drop()
            toast(t`Translation deleted`)
            onLocale(entry.translations.find((x) => x.locale !== locale)?.locale ?? changelog.default_locale)
          },
        }),
    })
  }
  const remove = () =>
    confirm({
      title: <Trans>Delete this post?</Trans>,
      description: <Trans>Every translation is deleted. Broadcasts made from it stay.</Trans>,
      confirm: <Trans>Delete post</Trans>,
      run: () =>
        m.remove.mutate(undefined, {
          onSuccess: () => {
            w.drop()
            toast(t`Post deleted`)
            onBack()
          },
        }),
    })
  const url = text?.url
  const mails = canManage && isPublic
  const look: PageAction[] = [
    ...(may && !isPublic
      ? [
          {
            id: "entry-schedule",
            label: scheduled ? t`Change the time` : t`Schedule`,
            keys: "s",
            run: () => setOpen("schedule"),
          },
        ]
      : []),
    ...(mails ? [{ id: "entry-mail", label: t`Mail this to subscribers`, keys: "m", run: () => setOpen("mail") }] : []),
    { id: "entry-preview", label: t`See it on the page`, keys: "v", run: () => setOpen("preview") },
    ...(url
      ? [
          {
            id: "entry-view",
            label: t`View the public page`,
            keys: "w",
            run: () => void window.open(url, "_blank", "noopener,noreferrer"),
          },
        ]
      : []),
  ]
  const textPublic = !!text && text.state !== "draft"
  const locked = entry.state !== "draft" && locale === changelog.default_locale
  const danger: PageAction[] = [
    ...(may && scheduled ? [{ id: "entry-unschedule", label: t`Unschedule`, keys: "u", run: unschedule }] : []),
    ...(may && isPublic ? [{ id: "entry-unpublish", label: t`Unpublish`, keys: "u", run: unpublish }] : []),
    ...(text && entry.translations.length > 1 && !locked && !readOnly && (may || !textPublic)
      ? [{ id: "entry-delete-text", label: t`Delete this translation`, run: removeText, destructive: true }]
      : []),
    ...(may || entry.state === "draft"
      ? [{ id: "entry-delete", label: t`Delete post`, keys: "Delete", run: remove, destructive: true }]
      : []),
  ]
  const at = entry.publish_at ? formatDateTime(entry.publish_at, i18n.locale) : ""
  const done = may && isPublic && textState === "published"
  return (
    <WritingPage
      name={t`Post`}
      placeholder={t`What is new?`}
      back={{ label: t`Updates`, to: "/updates", go: onBack }}
      open={url ? { label: t`View on page`, url } : undefined}
      w={w}
      badge={isPublic && textState !== "published" ? <TextState state={textState} /> : <EntryState entry={entry} />}
      locale={locale}
      page={changelog}
      texts={entry.translations}
      onLocale={onLocale}
      primary={
        readOnly
          ? undefined
          : {
              label: !may
                ? t`Submit draft`
                : isPublic && textState === "changed"
                  ? t`Publish changes`
                  : scheduled
                    ? t`Publish now`
                    : t`Publish`,
              run: () => void publish(),
              busy: m.publish.isPending,
              done,
            }
      }
      groups={[look, danger]}
      notices={
        <EntryNotices
          changelog={changelog}
          entry={entry}
          may={may}
          at={at}
          onSchedule={() => setOpen("schedule")}
          onPublish={() => void publish()}
        />
      }
      error={
        [m.publish, m.schedule, m.unpublish, m.unschedule, m.update, m.remove, m.removeTranslation].find((x) => x.error)
          ?.error
      }
      upload={upload}
      preview={<Preview title={w.fields.title} body={w.fields.body} />}
      details={
        <EntryDetails
          changelog={changelog}
          entry={entry}
          w={w}
          update={m.update}
          mails={mails}
          locale={locale}
          onLocale={(l) => void switchTo(l)}
          onMail={() => setOpen("mail")}
          publish={
            <EntryPublish
              entry={entry}
              may={may}
              onSchedule={() => setOpen("schedule")}
              onUnschedule={unschedule}
              onUnpublish={unpublish}
            />
          }
        />
      }
    >
      {open === "schedule" && (
        <PickTimeDialog
          title={<Trans>Schedule this post</Trans>}
          confirm={<Trans>Schedule</Trans>}
          initial={entry.publish_at ? new Date(entry.publish_at) : undefined}
          onPick={(date) => void schedule(date)}
          onClose={() => setOpen(null)}
        />
      )}
      {open === "mail" && (
        <MailEntry changelog={changelog} entry={entry} locale={locale} onClose={() => setOpen(null)} />
      )}
      {open === "preview" && (
        <ChangelogPreview changelog={changelog} entry={entry.id} locale={locale} onClose={() => setOpen(null)} />
      )}
      {dialog}
    </WritingPage>
  )
}

export function EntryPage() {
  const { t } = useLingui()
  const { changelogId, entryId } = useRoute("updates-changelogId-entries-entryId").params
  const { params, set } = useAddress()
  const { go } = useGo()
  const changelogs = useChangelogs()
  const entry = useEntry(changelogId, entryId)
  const changelog = changelogs.data?.find((c) => c.id === changelogId)
  const back = () => go("/updates")
  if (!changelog || !entry.data)
    return (
      <Opening
        title={t`Updates`}
        onBack={back}
        error={
          entry.error ??
          changelogs.error ??
          (changelogs.data && !changelog ? t`This changelog no longer exists.` : null)
        }
        onRetry={() => void entry.refetch()}
      />
    )
  const locale = languageFor(params.get("locale"), changelog, entry.data.translations)
  return (
    <Editor
      key={`${entryId}:${locale}`}
      changelog={changelog}
      entry={entry.data}
      locale={locale}
      onLocale={(l) => set({ locale: l })}
      onBack={back}
    />
  )
}
