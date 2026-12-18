import { Trans, useLingui } from "@lingui/react/macro"
import { EyeOffIcon, MessageSquareIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { Choices } from "@/components/Choices"
import { CopyText } from "@/components/CopyText"
import { ErrorAlert } from "@/components/ErrorAlert"
import { PickSelect } from "@/components/PickSelect"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Field, FieldLabel } from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { HostedPage } from "@/features/broadcasts/lists/HostedPage"
import { STACKS, subscribeLines, type Stack } from "@/features/broadcasts/lists/snippets"
import { useAddress } from "@/hooks/use-address"
import type { MailingList } from "@/lib/api"
import { useInboxes } from "@/lib/workspace"

const NAMES: Record<Stack, string> = { html: "HTML", react: "React", nuxt: "Nuxt", shadcn: "shadcn/ui", api: "API" }

export function SubscribeForm({ list }: { list: MailingList }) {
  const { t } = useLingui()
  const { set } = useAddress()
  const inbox = (useInboxes().data ?? []).find((i) => i.id === list.inbox_id)
  const channels = useInboxChannels(list.inbox_id)
  const chats = (channels.data ?? []).flatMap((c) => (c.kind === "chat" && c.chat ? [{ ...c, chat: c.chat }] : []))
  const [picked, setPicked] = useState("")
  const [stack, setStack] = useState<Stack>("html")
  const channel = chats.find((c) => c.id === picked) ?? chats[0]
  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <HostedPage list={list} />
      <p className="text-sm text-muted-foreground">
        <Trans>
          The form shows an unticked consent box and stores the exact words the person agreed to. It works only on the
          sites the chat channel allows; the channel key is public.
        </Trans>
      </p>
      {!list.public && (
        <Alert>
          <EyeOffIcon className="text-warn" />
          <AlertDescription>
            <p>
              <Trans>
                This list is private, so forms do not offer it. Make it public in the settings to use a form.
              </Trans>
            </p>
            <button type="button" className="underline underline-offset-4" onClick={() => set({ tab: "settings" })}>
              <Trans>Open the settings</Trans>
            </button>
          </AlertDescription>
        </Alert>
      )}
      {channels.isPending ? (
        <Skeleton className="h-48 w-full" />
      ) : channels.error && !channels.data ? (
        <ErrorAlert error={channels.error} onRetry={() => void channels.refetch()} />
      ) : !channel ? (
        <Alert>
          <MessageSquareIcon />
          <AlertDescription>
            <p>
              <Trans>
                Forms run on a website chat channel of this inbox, which lists the sites they may be used on. This inbox
                has none yet.
              </Trans>
            </p>
            <Link to={`/settings/inboxes/${list.inbox_id}`}>
              <Trans>Add a website chat in the inbox settings</Trans>
            </Link>
          </AlertDescription>
        </Alert>
      ) : (
        <>
          {chats.length > 1 && (
            <Field>
              <FieldLabel htmlFor="form-channel">
                <Trans>Website chat channel</Trans>
              </FieldLabel>
              <PickSelect
                id="form-channel"
                value={channel.id}
                options={chats.map((c) => [c.id, c.name])}
                onChange={setPicked}
              />
            </Field>
          )}
          <div className="flex flex-col gap-2 text-sm">
            <p>
              <Trans>The form works on these addresses:</Trans>
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {channel.chat.allowed_origins.map((o) => (
                <li key={o} dir="ltr">
                  <Badge variant="outline">{o}</Badge>
                </li>
              ))}
            </ul>
          </div>
          <Choices
            label={t`Site generator`}
            value={stack}
            options={STACKS.map((s) => [s, NAMES[s]] as const)}
            onChange={setStack}
          />
          <CopyText
            value={subscribeLines(
              stack,
              window.location.origin,
              channel.chat.public_key,
              list.id,
              inbox?.default_locale === "tr"
            )}
          />
        </>
      )}
    </div>
  )
}
