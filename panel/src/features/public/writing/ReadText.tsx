import { Trans } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { MailFrame } from "@/components/mail/MailFrame"
import { Skeleton } from "@/components/ui/skeleton"
import { useDark } from "@/lib/theme"

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

const STYLE = `
html{background:#fff}
html.dark{background:#141414}
body{margin:0;padding:24px;font:16px/1.65 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:#1c1917;overflow-wrap:anywhere}
html.dark body{color:#e7e5e4}
h1{font-size:28px;line-height:1.2;margin:0 0 20px}
h2{font-size:22px;margin:32px 0 8px}
h3{font-size:18px;margin:24px 0 6px}
p,ul,ol,pre,blockquote,table{margin:0 0 16px}
a{color:#2563eb}
html.dark a{color:#8ab4ff}
img{max-width:100%;height:auto;border-radius:8px}
code{font:14px ui-monospace,SFMono-Regular,Menlo,monospace;background:rgba(127,127,127,.15);padding:1px 5px;border-radius:5px}
pre{background:rgba(127,127,127,.12);padding:12px 14px;border-radius:10px;overflow:auto}
pre code{background:none;padding:0}
blockquote{border-inline-start:3px solid rgba(127,127,127,.4);padding-inline-start:14px;margin-inline-start:0;color:inherit;opacity:.85}
table{border-collapse:collapse;width:100%}
th,td{border:1px solid rgba(127,127,127,.35);padding:6px 10px;text-align:start}
`

export function RenderedText({
  title,
  query,
  label,
}: {
  title: string
  query: { data?: string; error: unknown }
  label: string
}) {
  const dark = useDark()
  if (query.error) return <ErrorAlert error={query.error} />
  if (query.data === undefined) return <Skeleton className="h-96 w-full" />
  const doc = `<!doctype html><html${dark ? ' class="dark"' : ""}><head><meta charset="utf-8"><style>${STYLE}</style></head><body><h1>${escapeHtml(title)}</h1>${query.data}</body></html>`
  return (
    <div className="overflow-hidden rounded-lg border">
      <MailFrame html={doc} title={label} dark={dark} />
    </div>
  )
}

export function OriginalText({ source, language }: { source?: { title: string; body: string }; language: string }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border p-6">
      <p className="text-sm text-muted-foreground">
        <Trans>Original in {language}</Trans>
      </p>
      {source ? (
        <>
          <h2 dir="auto" className="text-lg font-semibold">
            {source.title}
          </h2>
          <div dir="auto" className="leading-relaxed wrap-anywhere whitespace-pre-wrap">
            {source.body}
          </div>
        </>
      ) : (
        <p className="text-sm">
          <Trans>The main language has no text yet.</Trans>
        </p>
      )}
    </section>
  )
}
