import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { firstLine } from "@/features/linking/firstLine"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { useIdeas, useLinkIdea, useStartDiscussion } from "@/features/linking/queries"
import { useDebounced } from "@/hooks/use-debounced"
import type { Conversation } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { toast } from "@/lib/toast"

function NewIdea({ c, onClose }: { c: Conversation; onClose: () => void }) {
  const { t } = useLingui()
  const start = useStartDiscussion(c)
  const text = c.feedback?.text?.trim() ?? ""
  const [title, setTitle] = useState((firstLine(text) || c.subject).slice(0, 200))
  const [body, setBody] = useState(text)
  return (
    <LinkForm
      title={<Trans>New idea from this feedback</Trans>}
      description={
        <Trans>
          Starts an idea in the Ideas stage and links this feedback to it. Nothing of the feedback is shown except the
          text below.
        </Trans>
      }
      submit={<Trans>Start the idea</Trans>}
      busy={start.isPending}
      ready={title.trim().length >= 3 && !!body.trim()}
      error={start.error}
      onClose={onClose}
      onSubmit={() =>
        start.mutate(
          { kind: "idea", title: title.trim(), body: body.trim() },
          {
            onSuccess: () => {
              toast(t`Idea started`)
              onClose()
            },
          }
        )
      }
    >
      <LinkField id="idea-title" label={<Trans>Title</Trans>}>
        <Input id="idea-title" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
      </LinkField>
      <LinkField id="idea-body" label={<Trans>Description</Trans>} hint={<Trans>Markdown works.</Trans>}>
        <Textarea
          id="idea-body"
          maxLength={20000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className="max-h-64"
        />
      </LinkField>
    </LinkForm>
  )
}

export function IdeaDialog({ c, onClose }: { c: Conversation; onClose: () => void }) {
  const { t } = useLingui()
  const text = useEnumText()
  const [q, setQ] = useState("")
  const [creating, setCreating] = useState(false)
  const { board, ideas, pending, error } = useIdeas(c.inbox_id, useDebounced(q, 250))
  const link = useLinkIdea(c)
  if (creating) return <NewIdea c={c} onClose={onClose} />
  return (
    <CommandDialog
      open
      onOpenChange={(o) => !o && !link.isPending && onClose()}
      title={t`Link to an idea`}
      description={t`Pick an idea of this inbox’s board`}
    >
      <Command shouldFilter={false} loop>
        <CommandInput value={q} onValueChange={setQ} placeholder={t`Search ideas`} />
        <ErrorAlert error={link.error ?? error} />
        <CommandList>
          <CommandEmpty>
            {pending ? (
              <Spinner className="mx-auto" />
            ) : (
              <Trans>This inbox has no roadmap board. Create one under Roadmap first.</Trans>
            )}
          </CommandEmpty>
          {board &&
            ideas.map(({ id, title, stage }) => (
              <CommandItem
                key={id}
                value={id}
                disabled={link.isPending || c.idea?.id === id}
                onSelect={() =>
                  link.mutate(id, {
                    onSuccess: () => {
                      toast(t`Linked to ${title}`)
                      onClose()
                    },
                  })
                }
              >
                <span className="truncate">{title}</span>
                {stage && <CommandShortcut>{text.stage[stage]}</CommandShortcut>}
              </CommandItem>
            ))}
          {board && (
            <CommandItem value="new" onSelect={() => setCreating(true)}>
              <PlusIcon />
              <Trans>New idea from this feedback</Trans>
            </CommandItem>
          )}
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
