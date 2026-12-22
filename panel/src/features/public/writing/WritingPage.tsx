import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, TriangleAlertIcon } from "lucide-react"
import { useRef, useState } from "react"

import { Choices } from "@/components/Choices"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { usePublicError } from "@/features/public/errors"
import { ItemFrame } from "@/features/public/ItemFrame"
import { Notice } from "@/features/public/Notice"
import { OpenButton } from "@/features/public/OpenButton"
import { MarkdownArea, type AreaHandle } from "@/features/public/writing/MarkdownArea"
import { OriginalText } from "@/features/public/writing/ReadText"
import type { Writing, Written } from "@/features/public/writing/useWriting"
import { useWritingKeys } from "@/features/public/writing/useWritingKeys"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useLanguageName } from "@/lib/format"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { alt, mod } from "@/lib/shortcuts"
import { cn } from "@/lib/utils"

type Pane = "write" | "preview" | "original"

function SaveState<T extends Written>({ w }: { w: Writing<T> }) {
  return (
    <span role="status" className="flex items-center gap-1.5 text-[13px] text-ink-quiet [&>svg]:size-3.5">
      {w.saving ? (
        <>
          <Spinner />
          <Trans>Saving…</Trans>
        </>
      ) : !w.titleOk && (w.fields.title || w.fields.body) ? (
        <Trans>The title needs at least 3 characters</Trans>
      ) : w.dirty ? (
        <span className="text-warn">
          <Trans>Unsaved changes</Trans>
        </span>
      ) : (
        w.text && (
          <>
            <CheckIcon className="text-good" />
            <Trans>Saved</Trans>
          </>
        )
      )}
    </span>
  )
}

export function WritingPage<T extends Written>({
  name,
  placeholder,
  back,
  w,
  badge,
  locale,
  page,
  texts,
  onLocale,
  primary,
  open,
  groups,
  notices,
  error,
  upload,
  preview,
  details,
  below,
  children,
}: {
  name: string
  placeholder: string
  back: { label: string; to: string; go: () => void }
  w: Writing<T>
  badge: React.ReactNode
  locale: string
  page: { locales: string[]; default_locale: string }
  texts: T[]
  onLocale: (locale: string) => void
  primary?: { label: string; run: () => void; busy: boolean; done: boolean }
  open?: { label: string; url: string }
  groups: PageAction[][]
  notices?: React.ReactNode
  error: unknown
  upload: { mutateAsync: (file: File) => Promise<{ markdown: string }>; isPending: boolean }
  preview: React.ReactNode
  details: React.ReactNode
  below?: React.ReactNode
  children?: React.ReactNode
}) {
  const { t } = useLingui()
  const errorText = usePublicError()
  const language = useLanguageName()
  const [pane, setPane] = useState<Pane>("write")
  const area = useRef<AreaHandle>(null)
  const main = page.default_locale
  const translated = locale !== main
  const languages = [...new Set([main, ...page.locales, ...texts.map((x) => x.locale)])]
  const textOf = (l: string) => texts.find((x) => x.locale === l)
  const switchTo = async (l: string | undefined) => {
    if (!l || l === locale) return
    await w.save()
    if (!w.unsaved()) onLocale(l)
  }
  const toggle = (next: Pane) => setPane((p) => (p === next ? "write" : next))
  const here = languages.indexOf(locale)
  usePageActions({
    title: name,
    actions: [
      ...(primary && !primary.done
        ? [{ id: "text-publish", label: primary.label, keys: `${mod} ↵`, run: () => !primary.done && primary.run() }]
        : []),
      { id: "text-save", label: t`Save now`, keys: `${mod} s`, run: () => void w.save() },
      { id: "text-preview", label: t`Preview`, keys: `${alt} p`, run: () => toggle("preview") },
      ...(translated
        ? [{ id: "text-original", label: t`Original text`, keys: `${alt} c`, run: () => toggle("original") }]
        : []),
      ...(languages.length > 1
        ? [
            {
              id: "text-lang-back",
              label: t`Previous language`,
              keys: "[",
              run: () => void switchTo(languages[here - 1]),
            },
            { id: "text-lang-next", label: t`Next language`, keys: "]", run: () => void switchTo(languages[here + 1]) },
          ]
        : []),
      ...groups.flat(),
    ],
  })
  useHotkeys({ Escape: back.go })
  useWritingKeys(area, { w, primary, toggle, translated })
  const title = (
    <input
      value={w.fields.title}
      maxLength={200}
      readOnly={w.readOnly}
      autoFocus={!w.text}
      aria-label={t`Title`}
      placeholder={placeholder}
      dir="auto"
      className="w-full bg-transparent px-4 pt-6 text-2xl font-semibold outline-none placeholder:text-muted-foreground md:px-8 md:text-3xl"
      onChange={(e) => w.set({ title: e.target.value })}
    />
  )
  return (
    <ItemFrame
      place={{ to: back.to, label: back.label }}
      title={w.fields.title || placeholder}
      badges={badge}
      meta={<SaveState w={w} />}
      aside={details}
      actions={
        <>
          {open && (
            <OpenButton href={open.url} className="max-sm:hidden">
              {open.label}
            </OpenButton>
          )}
          {primary && !primary.done && (
            <Button title={`${primary.label} (${mod} ↵)`} disabled={!w.titleOk || primary.busy} onClick={primary.run}>
              {primary.busy && <Spinner data-icon="inline-start" />}
              {primary.label}
            </Button>
          )}
          <ActionMenu keys groups={groups} />
        </>
      }
    >
      {notices}
      {w.text?.outdated && !w.readOnly && (
        <Notice
          icon={<TriangleAlertIcon className="text-warn" />}
          actions={
            <>
              <Button variant="outline" size="sm" onClick={() => setPane("original")}>
                <Trans>Show original</Trans>
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={w.saving || !w.titleOk}
                onClick={() => void w.markCurrent()}
              >
                <Trans>Mark up to date</Trans>
              </Button>
            </>
          }
        >
          <Trans>The original changed after this translation was written.</Trans>
        </Notice>
      )}
      {w.conflict && (
        <Notice
          icon={<TriangleAlertIcon className="text-warn" />}
          actions={
            <>
              <Button variant="outline" size="sm" onClick={() => w.conflict && w.adopt(w.conflict)}>
                <Trans>Use their version</Trans>
              </Button>
              <Button variant="outline" size="sm" onClick={w.keepMine}>
                <Trans>Keep mine</Trans>
              </Button>
            </>
          }
        >
          <Trans>Someone saved this text while you were editing.</Trans>
        </Notice>
      )}
      <ErrorAlert error={errorText(w.error ?? error)} />
      <section
        aria-label={name}
        className="overflow-hidden rounded-xl border bg-card max-sm:-mx-4 max-sm:rounded-none max-sm:border-x-0"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-2 py-1">
          <div role="tablist" aria-label={t`Language`} className="flex min-w-0 items-center gap-0.5 overflow-x-auto">
            {languages.map((l) => {
              const text = textOf(l)
              return (
                <button
                  key={l}
                  type="button"
                  role="tab"
                  aria-selected={l === locale}
                  onClick={() => void switchTo(l)}
                  className={cn(
                    "flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-sm:h-10",
                    l === locale && "bg-background font-medium text-foreground shadow-xs"
                  )}
                >
                  {language(l)}
                  {l === main && languages.length > 1 && (
                    <span className="text-xs font-normal text-muted-foreground">
                      <Trans>main</Trans>
                    </span>
                  )}
                  {text?.outdated && (
                    <span className="rounded bg-warn/10 px-1 text-xs font-normal text-warn">
                      <Trans>Out of date</Trans>
                    </span>
                  )}
                  {!text && (
                    <span className="text-xs font-normal text-muted-foreground">
                      <Trans>not written</Trans>
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          <span className="ms-auto flex items-center gap-3">
            <Choices<Pane>
              size="sm"
              label={t`Show`}
              value={pane}
              options={[
                ["write", t`Write`],
                ["preview", t`Preview`],
                ...(translated ? [["original", t`Original`] as const] : []),
              ]}
              onChange={setPane}
            />
          </span>
        </div>
        {pane === "write" ? (
          <MarkdownArea
            handle={area}
            title={title}
            value={w.fields.body}
            readOnly={w.readOnly}
            label={t`Text`}
            placeholder={t`Write in Markdown…`}
            uploading={upload.isPending}
            upload={upload.mutateAsync}
            onChange={(body) => w.set({ body })}
            onError={w.fail}
          />
        ) : (
          <div className="p-4 md:p-6">
            {pane === "preview" ? preview : <OriginalText source={textOf(main)} language={language(main)} />}
          </div>
        )}
      </section>
      {below}
      {children}
    </ItemFrame>
  )
}
