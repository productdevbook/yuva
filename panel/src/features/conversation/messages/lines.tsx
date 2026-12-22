import { MailPreview } from "@/components/mail/MailPreview"
import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"

import { Marker, MarkerContent } from "@/components/ui/marker"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { EventLine } from "@/features/conversation/messages/Events"
import { Time } from "@/features/conversation/messages/parts"
import { Said } from "@/features/conversation/messages/Said"
import type { PendingReply } from "@/features/conversation/outbox"
import { RatingMark } from "@/features/conversation/rating"
import { api, unwrap, type Message } from "@/lib/api"
import { useDayLabel } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { memberName } from "@/lib/workspace"

export function DayMarker({ iso }: { iso: string }) {
  const dayLabel = useDayLabel()
  return (
    <Marker variant="separator">
      <MarkerContent>{dayLabel(iso)}</MarkerContent>
    </Marker>
  )
}

export function ImportedMarker() {
  return (
    <Marker variant="separator">
      <MarkerContent>
        <Trans>Imported history above · new in Yuva below</Trans>
      </MarkerContent>
    </Marker>
  )
}

export function FoldedLetters({ count: hidden, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <Marker variant="separator" render={<button type="button" aria-expanded={false} onClick={onOpen} />}>
      <MarkerContent>
        <Plural value={hidden} one="# earlier message" other="# earlier messages" />
      </MarkerContent>
    </Marker>
  )
}

export function Rated({ m, ctx, name }: { m: Message; ctx: ThreadContext; name: string }) {
  const first = name.split(" ")[0]
  const rating = m.event?.rating
  if (!rating) return <EventLine m={m} ctx={ctx} />
  return (
    <Marker>
      <MarkerContent>
        <Trans>
          {first} rated the conversation <RatingMark rating={rating} />
        </Trans>
        {m.body && ` · “${m.body}”`}
      </MarkerContent>
      <Time iso={m.created_at} />
    </Marker>
  )
}

function useRemover(m: Message, ctx: ThreadContext) {
  const { t } = useLingui()
  const { workspaceId: ws, canManage } = useSession()
  const by = m.redacted_by
  const keyId = by?.member_id ? undefined : by?.api_key_id
  const apiKeys = useQuery({
    queryKey: keys.apiKeys(ws),
    queryFn: () => unwrap(api.GET("/v1/api-keys")).then((r) => r.items),
    enabled: canManage && !!keyId,
  })
  const member = by?.member_id ? ctx.members.get(by.member_id) : undefined
  if (member) return memberName(member)
  if (!keyId) return t`a former member`
  const key = apiKeys.data?.find((k) => k.id === keyId)
  return key ? key.bot_name || key.name : t`an API key`
}

export function RedactedLine({ m, ctx }: { m: Message; ctx: ThreadContext }) {
  const who = useRemover(m, ctx)
  return (
    <Marker data-message-id={m.id}>
      <MarkerContent>
        <Trans>Removed by {who}</Trans>
      </MarkerContent>
      <Time iso={m.redacted_at ?? m.created_at} />
    </Marker>
  )
}

export function Sending({ p }: { p: PendingReply }) {
  return (
    <Said
      team
      faded
      text={
        p.markdown && p.body.trim() ? (
          <div className="whitespace-normal">
            <MailPreview body={p.body} files={p.files} kept={p.kept} />
          </div>
        ) : (
          p.body.trim() ||
          [...p.kept, ...p.savedFiles]
            .map((a) => a.filename)
            .concat(p.files.map((f) => f.name))
            .join(", ")
        )
      }
      footer={
        p.sendAt ? (
          <Trans>Scheduling…</Trans>
        ) : p.close ? (
          <Trans>Sending, then closing…</Trans>
        ) : (
          <Trans>Sending…</Trans>
        )
      }
    />
  )
}

export function ContactTyping({ name }: { name: string }) {
  return (
    <Marker role="status">
      <MarkerContent className="shimmer">
        <Trans>{name} is typing…</Trans>
      </MarkerContent>
    </Marker>
  )
}
