import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, TriangleAlertIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { BackButton } from "@/components/BackButton"
import { ErrorAlert } from "@/components/ErrorAlert"
import { LineTabs } from "@/components/LineTabs"
import { Page } from "@/components/Page"
import { PickSelect } from "@/components/PickSelect"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { usePublicError } from "@/features/public/errors"
import { Notice } from "@/features/public/Notice"
import { MarkdownArea, type AreaHandle } from "@/features/public/writing/MarkdownArea"
import { OriginalText } from "@/features/public/writing/ReadText"
import { useTextState } from "@/features/public/writing/states"
import type { Writing, Written } from "@/features/public/writing/useWriting"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useLatest } from "@/hooks/use-latest"
import { useLanguageName } from "@/lib/format"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { alt, mod } from "@/lib/shortcuts"
import { cn } from "@/lib/utils"

type Pane = "write" | "preview" | "original"

function SaveState<T extends Written>({ w }: { w: Writing<T> }) {
  return (
    <span role="status" className="flex items-center gap-1.5 text-sm text-muted-foreground [&>svg]:size-3.5">
      {w.saving ? (
        <>
          <Spinner />
          <Trans>Saving…</Trans>
        </>
      ) : !w.titleOk && (w.fields.title || w.fields.body) ? (
        <Trans>The title needs at least 3 characters</Trans>
      ) : w.dirty ? (
        <Trans>Unsaved changes</Trans>
      ) : (
        w.text && (
          <>
            <CheckIcon />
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
  groups,
  notices,
  error,
  upload,
  preview,
  details,
  children,
}: {
  name: string
  placeholder: string
  back: { label: React.ReactNode; go: () => void }
  w: Writing<T>
  badge: React.ReactNode
  locale: string
  page: { locales: string[]; default_locale: string }
  texts: T[]
  onLocale: (locale: string) => void
  primary?: { label: string; run: () => void; busy: boolean; done: boolean }
  groups: PageAction[][]
  notices?: React.ReactNode
  error: unknown
  upload: { mutateAsync: (file: File) => Promise<{ markdown: string }>; isPending: boolean }
  preview: React.ReactNode
  details: React.ReactNode
  children?: React.ReactNode
}) {
  const { t } = useLingui()
  const errorText = usePublicError()
  const language = useLanguageName()
  const stateName = useTextState()
  const [pane, setPane] = useState<Pane>("write")
  const area = useRef<AreaHandle>(null)
  const main = page.default_locale
  const translated = locale !== main
  const languages = [...new Set([...page.locales, ...texts.map((x) => x.locale)])]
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
  const keys = useLatest({ w, primary, toggle, translated })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return
      const now = keys.current
      const withMod = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey
      const inText = area.current?.focused()
      const run = withMod
        ? {
            KeyS: () => void now.w.save(),
            Enter: () => now.primary && !now.primary.done && now.primary.run(),
            ...(inText ? { KeyB: () => area.current?.format("bold"), KeyI: () => area.current?.format("italic") } : {}),
          }[e.code]
        : e.altKey && !e.metaKey && !e.ctrlKey
          ? {
              KeyK: () => area.current?.format("link"),
              KeyI: () => area.current?.pickImage(),
              KeyP: () => now.toggle("preview"),
              KeyC: () => now.translated && now.toggle("original"),
            }[e.code]
          : undefined
      if (!run) return
      e.preventDefault()
      run()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [keys])
  return (
    <Page
      back={<BackButton onClick={back.go}>{back.label}</BackButton>}
      aside={pane === "write" && details}
      meta={
        <>
          {badge}
          <SaveState w={w} />
        </>
      }
      nav={
        <LineTabs<Pane>
          label={t`Show`}
          value={pane}
          tabs={[
            ["write", t`Write`],
            ["preview", t`Preview`],
            ...(translated ? [["original", t`Original`] as const] : []),
          ]}
          onChange={setPane}
        />
      }
      title={
        <input
          value={w.fields.title}
          maxLength={200}
          readOnly={w.readOnly}
          autoFocus={!w.text}
          aria-label={t`Title`}
          placeholder={placeholder}
          dir="auto"
          className="field-sizing-content max-w-full min-w-48 bg-transparent outline-none placeholder:text-muted-foreground"
          onChange={(e) => w.set({ title: e.target.value })}
        />
      }
      actions={
        <>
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
      {languages.length > 1 && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-56">
            <PickSelect
              label={t`Language`}
              value={locale}
              options={languages.map((l) => [l, `${language(l)} · ${stateName(textOf(l))}`])}
              onChange={(l) => void switchTo(l)}
            />
          </div>
        </div>
      )}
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
      <div className={cn("grid items-start gap-8", pane !== "write" && "lg:grid-cols-2")}>
        <div className={cn("min-w-0", pane !== "write" && "hidden lg:block")}>
          <MarkdownArea
            handle={area}
            value={w.fields.body}
            readOnly={w.readOnly}
            label={t`Text`}
            placeholder={t`Write in Markdown…`}
            uploading={upload.isPending}
            upload={upload.mutateAsync}
            onChange={(body) => w.set({ body })}
            onError={w.fail}
          />
        </div>
        {pane === "preview"
          ? preview
          : pane === "original" && <OriginalText source={textOf(main)} language={language(main)} />}
      </div>
      {children}
    </Page>
  )
}
