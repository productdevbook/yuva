import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { firstLine } from "@/features/linking/firstLine"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { useDocsPages, useStartDiscussion } from "@/features/linking/queries"
import type { Conversation, Message } from "@/lib/api"
import { hostPath, pageOf } from "@/lib/source"
import { toast } from "@/lib/toast"

const isMessage = (m: Message) => m.kind === "message" && !m.draft

export function DiscussionDialog({
  c,
  messages,
  onClose,
}: {
  c: Conversation
  messages: Message[]
  onClose: () => void
}) {
  const { t } = useLingui()
  const start = useStartDiscussion(c)
  const page = pageOf(c)
  const known = useDocsPages(c.inbox_id, !page).data ?? []
  const asked = messages.find((m) => isMessage(m) && m.direction !== "out")?.body.trim() ?? ""
  const answered = messages.findLast((m) => isMessage(m) && m.direction === "out" && m.author.type === "member")
  const [title, setTitle] = useState((c.subject || firstLine(asked)).slice(0, 200))
  const [body, setBody] = useState(asked)
  const [answer, setAnswer] = useState(answered?.body.trim() ?? "")
  const [url, setUrl] = useState("")
  return (
    <LinkForm
      title={<Trans>Turn into a discussion</Trans>}
      description={
        <Trans>
          Starts a public thread with the text below. The conversation stays private and unchanged; nothing else of it
          is shown.
        </Trans>
      }
      submit={<Trans>Make it public</Trans>}
      busy={start.isPending}
      ready={title.trim().length >= 3 && !!body.trim() && (!!page || URL.canParse(url.trim()))}
      error={start.error}
      onClose={onClose}
      onSubmit={() =>
        start.mutate(
          {
            title: title.trim(),
            body: body.trim(),
            answer: answer.trim() || undefined,
            page_url: page ? undefined : url.trim(),
          },
          {
            onSuccess: () => {
              toast(t`Discussion started`)
              onClose()
            },
          }
        )
      }
    >
      <Alert>
        <AlertDescription>
          <Trans>
            Anyone who opens the page can read this. Remove names, e-mail addresses, order numbers and anything else
            personal.
          </Trans>
        </AlertDescription>
      </Alert>
      <LinkField
        id="discussion-page"
        label={<Trans>Page</Trans>}
        hint={!page && <Trans>The documentation page to put it under, on a site of this inbox.</Trans>}
      >
        <Input
          id="discussion-page"
          type="url"
          readOnly={!!page}
          list="discussion-pages"
          maxLength={2000}
          dir="ltr"
          value={page ?? url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://docs.example.com/guide"
        />
        <datalist id="discussion-pages">
          {known.map((k) => (
            <option key={k.page} value={k.page}>
              {k.title || hostPath(k.page)}
            </option>
          ))}
        </datalist>
      </LinkField>
      <LinkField id="discussion-title" label={<Trans>Title</Trans>}>
        <Input id="discussion-title" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
      </LinkField>
      <LinkField id="discussion-body" label={<Trans>Question</Trans>} hint={<Trans>Markdown works.</Trans>}>
        <Textarea
          id="discussion-body"
          maxLength={20000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className="max-h-64"
        />
      </LinkField>
      <LinkField
        id="discussion-answer"
        label={<Trans>Answer (optional)</Trans>}
        hint={<Trans>Posted by you and marked as the accepted answer.</Trans>}
      >
        <Textarea
          id="discussion-answer"
          maxLength={20000}
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          className="max-h-64"
        />
      </LinkField>
    </LinkForm>
  )
}
