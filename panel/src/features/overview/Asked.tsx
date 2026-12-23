import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ActivityIcon, MessagesSquareIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { scoped } from "@/app/places"
import { Box } from "@/components/Box"
import { LinkButton } from "@/components/LinkButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { useDocsSites } from "@/features/docs/queries"
import { useMentions } from "@/features/inbox/queries"
import type { Home } from "@/features/overview/data"
import { formatShort } from "@/lib/format"
import { productOf, type Product } from "@/lib/products"
import { memberName, useMemberMap } from "@/lib/workspace"

const line = "y-li items-start"

function Mark({ children }: { children: React.ReactNode }) {
  return <span className="y-av y-s24 y-t2">{children}</span>
}

export function Asked({ home, products }: { home: Home; products: Product[] }) {
  const { t, i18n } = useLingui()
  const members = useMemberMap()
  const mentions = (useMentions().data?.pages[0]?.items ?? []).filter((m) => !m.seen).slice(0, 3)
  const unanswered = (useDocsSites("", 30).data ?? []).reduce((n, s) => n + s.unanswered_threads + s.pending_posts, 0)
  const name = (id: string) => productOf(products, id)?.inbox.name
  const pages = home.status_pages.filter((p) => !p.published || (p.state !== "operational" && p.components.length > 0))
  const count = pages.length + mentions.length + (unanswered > 0 ? 1 : 0)
  return (
    <Box label={t`Asked of you`} title={<Trans>Asked of you</Trans>} note={count > 0 ? i18n.number(count) : undefined}>
      {pages.map((p) => {
        const product = name(p.inbox_id) || p.name
        return (
          <div key={p.id} className={line}>
            <ActivityIcon aria-hidden className="y-i y-tn-wa mt-0.5 shrink-0" size={16} />
            <span className="y-grow min-w-0">
              <span className="y-t block">
                {p.published ? (
                  <Trans>{product} reports a problem</Trans>
                ) : (
                  <Trans>The status page of {product} is not published</Trans>
                )}
              </span>
              <span className="y-sub block">
                {p.published ? (
                  <Trans>Keep the status page up to date until it is solved</Trans>
                ) : (
                  <Trans>Customers read about outages there once it is</Trans>
                )}
              </span>
              <LinkButton to={scoped("/status", p.inbox_id)} variant="outline" size="sm" className="y-mt8 w-fit">
                {p.published ? <Trans>Post an update</Trans> : <Trans>Open status page</Trans>}
              </LinkButton>
            </span>
          </div>
        )
      })}
      {mentions.map(({ note, conversation }) => {
        const author = note.author.member_id ? members.get(note.author.member_id) : undefined
        const who = author ? memberName(author) : t`A teammate`
        const contact = conversation.contact.name || conversation.contact.email
        return (
          <Link key={note.id} to={`/inbox/${conversation.id}`} className={line}>
            <PersonAvatar name={who} size="sm" src={author?.avatar_url} />
            <span className="y-grow min-w-0">
              <span className="y-t block">
                <Trans>{who} mentioned you</Trans>
              </span>
              <span className="y-sub y-el block" dir="auto">
                {[contact, conversation.subject, formatShort(note.created_at, i18n.locale)].filter(Boolean).join(" · ")}
              </span>
            </span>
          </Link>
        )
      })}
      {unanswered > 0 && (
        <Link to="/docs" className={line}>
          <Mark>
            <MessagesSquareIcon aria-hidden className="y-i" size={14} />
          </Mark>
          <span className="y-grow min-w-0">
            <span className="y-t block">
              <Plural value={unanswered} one="# discussion has no answer" other="# discussions have no answer" />
            </span>
            <span className="y-sub block">
              <Trans>Docs</Trans>
            </span>
          </span>
        </Link>
      )}
      {count === 0 && (
        <div className="y-empty">
          <p>
            <Trans>Nothing is waiting for you. Everyone has an answer.</Trans>
          </p>
        </div>
      )}
    </Box>
  )
}
