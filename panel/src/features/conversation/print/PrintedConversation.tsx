import { Trans, useLingui } from "@lingui/react/macro"
import { useEffect, useMemo, useRef } from "react"

import { useCurrent } from "@/features/conversation/current"
import { useAuthorName, type ThreadContext } from "@/features/conversation/messages/context"
import { useLeftOutText } from "@/features/conversation/messages/LeftOut"
import { addressLine } from "@/features/conversation/messages/Recipients"
import { changedSubjects } from "@/features/conversation/messages/rows"
import { inlineImages, listedFiles } from "@/features/conversation/messages/useMail"
import { isTeamOnly } from "@/features/conversation/print/printed"
import type { Message } from "@/lib/api"
import { prepare, readingStyle } from "@/lib/emailFrame"
import { formatBytes, formatDateTime } from "@/lib/format"
import { useSession } from "@/lib/session"

const MAIL_STYLE = `${readingStyle({
  dark: false,
  font: "inherit",
  size: "inherit",
  line: "inherit",
  fg: "#111",
  muted: "#555",
  border: "#bbb",
  link: "#111",
  code: "#f3f3f3",
  card: "#fff",
})}
table{display:table;overflow:visible}
td,th{overflow-wrap:anywhere}
img,tr{break-inside:avoid}`

const NO_INLINE: ReadonlyMap<string, string> = new Map()

function PrintedHtml({
  html,
  images,
  inline = NO_INLINE,
}: {
  html: string
  images: boolean
  inline?: ReadonlyMap<string, string>
}) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = host.current
    if (!el) return
    const shadow = el.shadowRoot ?? el.attachShadow({ mode: "open" })
    shadow.innerHTML = `<style>${MAIL_STYLE}</style><div id="y" dir="auto">${prepare(html, images, inline)}</div>`
  }, [html, images, inline])
  return <div ref={host} data-mail className="body" />
}

function named(name: string | undefined, address: string | undefined) {
  if (!address || name?.includes(address)) return name || address
  return name ? `${name} <${address}>` : address
}

function PrintedMessage({ m, ctx, subject }: { m: Message; ctx: ThreadContext; subject?: string }) {
  const { t, i18n } = useLingui()
  const { workspaceId } = useSession()
  const author = useAuthorName(m, ctx)
  const leftOut = useLeftOutText()
  const inline = useMemo(() => inlineImages(m, workspaceId), [m, workspaceId])
  const e = m.email
  const facts = [
    [t`To`, addressLine(e?.to ?? m.forward?.to, ctx.inboxes)],
    [t`Cc`, addressLine(e?.cc, ctx.inboxes)],
    [t`Bcc`, addressLine(e?.bcc, ctx.inboxes)],
  ].filter(([, value]) => value)
  const files = [
    ...listedFiles(m, m.html, inline).map((a) => `${a.filename} · ${formatBytes(a.size, i18n.locale)}`),
    ...(e?.skipped_attachments ?? []).map(leftOut),
  ]
  return (
    <article>
      <div className="head">
        <h2 dir="auto">{named(author, m.direction === "in" ? e?.from : undefined)}</h2>
        {isTeamOnly(m) && (
          <span className="quiet">
            <Trans>only your team sees this</Trans>
          </span>
        )}
        <time className="quiet" dateTime={m.created_at}>
          {formatDateTime(m.created_at, i18n.locale)}
        </time>
      </div>
      {facts.map(([label, value]) => (
        <p key={label} className="quiet facts">
          {label}: {value}
        </p>
      ))}
      {subject && <h2 dir="auto">{subject}</h2>}
      {m.redacted_at ? (
        <p className="body quiet">
          <Trans>Removed</Trans>
        </p>
      ) : m.html ? (
        <PrintedHtml html={m.html} images={ctx.imagesShown.has(m.id)} inline={inline} />
      ) : (
        m.body && (
          <div className="body text" dir="auto">
            {m.body}
          </div>
        )
      )}
      {m.signature_html && <PrintedHtml html={m.signature_html} images />}
      {files.length > 0 && (
        <ul className="files quiet">
          {files.map((f, i) => (
            <li key={i}>{f}</li>
          ))}
        </ul>
      )}
    </article>
  )
}

export function PrintedConversation({ title, ctx, items }: { title: string; ctx: ThreadContext; items: Message[] }) {
  const { i18n } = useLingui()
  const { c, contact, name, inbox } = useCurrent()
  const subjects = changedSubjects(items, c.subject)
  const contactLine = named(name, contact?.emails[0])
  const others = (ctx.participants ?? [])
    .filter((p) => !contact?.emails.some((e) => e.toLowerCase() === p.email.toLowerCase()))
    .map((p) => named(p.name, p.email))
  const days = [
    ...new Set([items[0], items.at(-1)].flatMap((m) => (m ? [formatDateTime(m.created_at, i18n.locale)] : []))),
  ]
  return (
    <>
      <header>
        <h1 dir="auto">{title}</h1>
        <p>{[contactLine, ...others].join(", ")}</p>
        <p className="quiet">{[`#${c.number}`, inbox?.name, days.join(" – ")].filter(Boolean).join(" · ")}</p>
      </header>
      {items.map((m) => (
        <PrintedMessage key={m.id} m={m} ctx={ctx} subject={subjects.get(m.id)} />
      ))}
    </>
  )
}
