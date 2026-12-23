import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, EyeIcon, TriangleAlertIcon } from "lucide-react"
import { useRef, useState } from "react"

import { scoped } from "@/app/places"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Page } from "@/components/Page"
import type { Crumb } from "@/components/PageBar"
import { Seg } from "@/components/Seg"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { usePublicError } from "@/features/public/errors"
import { Notice } from "@/features/public/Notice"
import { OpenButton } from "@/features/public/OpenButton"
import { MarkdownArea, type AreaHandle } from "@/features/public/writing/MarkdownArea"
import { OriginalText } from "@/features/public/writing/ReadText"
import type { Writing, Written } from "@/features/public/writing/useWriting"
import { useWritingKeys } from "@/features/public/writing/useWritingKeys"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useLanguageName } from "@/lib/format"
import { useProduct } from "@/lib/products"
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
  trail: more = [],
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
  trail?: Crumb[]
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
  const [view, setView] = useState<"write" | "settings">("write")
  const product = useProduct().id
  const trail = [{ label: back.label, to: scoped(back.to, product) }, ...more]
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
  const showing: PageAction[] = translated
    ? [{ id: "text-original-menu", label: t`Original text`, keys: `${alt} c`, run: () => toggle("original") }]
    : []
  return (
    <Page
      title={w.fields.title || placeholder}
      crumbs={{ trail, name: w.fields.title || placeholder, badges: badge }}
      meta={<SaveState w={w} />}
      page="Article"
      actions={
        <>
          {open && (
            <OpenButton href={open.url} className="max-sm:hidden">
              {open.label}
            </OpenButton>
          )}
          <Button
            variant="outline"
            aria-pressed={pane === "preview"}
            title={`${t`Preview`} (${alt} P)`}
            onClick={() => toggle("preview")}
          >
            <EyeIcon aria-hidden className="y-i" size={16} />
            <Trans>Preview</Trans>
          </Button>
          {primary && !primary.done && (
            <Button title={`${primary.label} (${mod} ↵)`} disabled={!w.titleOk || primary.busy} onClick={primary.run}>
              {primary.busy && <Spinner data-icon="inline-start" />}
              {primary.label}
            </Button>
          )}
          <ActionMenu keys groups={[showing, ...groups]} />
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
      <div className="y-edm">
        <Seg
          label={t`View`}
          value={view}
          options={[
            ["write", t`Text`],
            ["settings", t`Settings`],
          ]}
          onChange={setView}
        />
      </div>
      <div className={cn("y-ed", view === "write" ? "y-v-w" : "y-v-s")}>
        <section aria-label={name} className="y-cd y-write">
          {pane === "write" ? (
            <MarkdownArea
              handle={area}
              value={w.fields.body}
              title={w.fields.title}
              readOnly={w.readOnly}
              autoFocus={!w.text}
              label={t`Text`}
              titleLabel={t`Title`}
              placeholder={t`Write in Markdown…`}
              titlePlaceholder={placeholder}
              uploading={upload.isPending}
              upload={upload.mutateAsync}
              onChange={(body) => w.set({ body })}
              onTitle={(title) => w.set({ title })}
              onError={w.fail}
            />
          ) : (
            <>
              <div className="y-tbar">
                <span className="y-s13 y-b5 self-center px-2">
                  {pane === "preview" ? <Trans>Preview</Trans> : <Trans>Original text</Trans>}
                </span>
                <span className="y-grow" />
                <Button variant="ghost" size="sm" onClick={() => setPane("write")}>
                  <Trans>Back to writing</Trans>
                </Button>
              </div>
              <div className="y-cb">
                {pane === "preview" ? preview : <OriginalText source={textOf(main)} language={language(main)} />}
              </div>
            </>
          )}
        </section>
        <aside aria-label={t`Settings`} className="y-side y-cd">
          {details}
        </aside>
      </div>
      {below}
      {children}
    </Page>
  )
}
