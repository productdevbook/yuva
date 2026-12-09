import { Trans, useLingui } from "@lingui/react/macro"

import { CardPreview, PreviewBox } from "@/components/SettingsCard"
import { memberName, useMembers } from "@/lib/workspace"

type Kind = "new" | "mention" | "sla"

function Post({ kind, product, content }: { kind: Kind; product: string; content: boolean }) {
  const { t } = useLingui()
  const people = (useMembers().data ?? []).map(memberName)
  const [first, second] = [people[0] ?? t`Ayşe`, people[1] ?? t`Mert`]
  const subject = t`Ticket e-mail did not arrive`
  const contact = t`Ahmet Yılmaz`
  const quote = t`The ticket e-mail did not arrive; when will it?`
  return (
    <div className="flex gap-2.5">
      <span
        aria-hidden
        className="grid size-7 shrink-0 place-items-center rounded-md bg-primary text-xs font-semibold text-primary-foreground"
      >
        Y
      </span>
      <div className="flex min-w-0 flex-col gap-0.5 text-[13px]">
        <p className="flex items-center gap-1.5">
          <span className="font-semibold">Yuva</span>
          <span className="rounded bg-muted px-1 text-[10px] text-muted-foreground">APP</span>
        </p>
        {kind === "new" && (
          <p>
            <b>
              <Trans>New conversation: {subject}</Trans>
            </b>
          </p>
        )}
        {kind === "mention" && (
          <p>
            <Trans>
              <b>{first}</b> mentioned <span className="text-primary">@{second}</span> in <b>{subject}</b>
            </Trans>
          </p>
        )}
        {kind === "sla" && (
          <>
            <p>
              <Trans>
                <b>SLA breached:</b> first reply, 1h 12m late
              </Trans>
            </p>
            <p className="font-semibold">{subject}</p>
          </>
        )}
        <p className="text-muted-foreground">
          {contact} · {product}
          {kind === "sla" && (
            <>
              {" · "}
              <Trans>Assigned to {second}</Trans>
            </>
          )}
        </p>
        {content && (
          <p className="border-s-2 ps-2 text-muted-foreground">{kind === "mention" ? `@${second} ${quote}` : quote}</p>
        )}
        <p className="text-xs text-muted-foreground">
          <span className="text-primary">
            <Trans>Open in Yuva</Trans>
          </span>
          {kind !== "sla" && (
            <>
              {" · "}
              <Trans>Reply in this thread to add a note</Trans>
            </>
          )}
        </p>
      </div>
    </div>
  )
}

export function SlackPreview({
  product,
  content,
  posts,
}: {
  product: string
  content: boolean
  posts: { channel: string; kinds: Kind[] }[]
}) {
  if (posts.length === 0) return null
  return (
    <CardPreview label={<Trans>Once saved, {product}’s posts look like this in the channels</Trans>}>
      <div className="flex flex-col gap-2">
        {posts.map((p) => (
          <PreviewBox key={p.channel}>
            <div className="flex flex-col gap-3">
              <p className="border-b pb-2 text-[13px] font-semibold">{p.channel}</p>
              {p.kinds.map((k) => (
                <Post key={k} kind={k} product={product} content={content} />
              ))}
            </div>
          </PreviewBox>
        ))}
      </div>
    </CardPreview>
  )
}
