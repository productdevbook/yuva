import { Trans, useLingui } from "@lingui/react/macro"
import { MailIcon } from "lucide-react"
import { useState } from "react"

import { Choices } from "@/components/Choices"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { InputGroup, InputGroupAddon, InputGroupTextarea } from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import { NoticePreview } from "@/features/status/NoticePreview"
import { NotifyField } from "@/features/status/NotifyField"
import { useIncidentMutations } from "@/features/status/queries"
import { nextStates, useStatusText } from "@/features/status/text"
import type { StatusIncident, StatusIncidentState, StatusPage } from "@/lib/api"
import { useAltKey } from "@/hooks/use-alt-key"
import { usePageActions } from "@/lib/pageActions"
import { alt, mod } from "@/lib/shortcuts"
import { toast } from "@/lib/toast"

export type UpdateDraft = { body: string; state?: StatusIncidentState }

export function UpdateForm({
  page,
  incident: i,
  draft,
  onDraft,
  input,
}: {
  page: StatusPage
  incident: StatusIncident
  draft: UpdateDraft
  onDraft: (next: UpdateDraft) => void
  input: React.Ref<HTMLTextAreaElement>
}) {
  const { t } = useLingui()
  const text = useStatusText()
  const { postUpdate } = useIncidentMutations(page.id)
  const [choice, setChoice] = useState<boolean>()
  const [previewing, setPreviewing] = useState(false)
  const states = nextStates(i)
  const state = draft.state && states.includes(draft.state) ? draft.state : i.state
  const closing = state === "resolved" || state === "completed"
  const ready = !!draft.body.trim() && !postUpdate.isPending
  const notify = choice ?? state !== i.state
  const asks = !!i.published_at && page.published && page.email_subscribers.enabled
  const mayPreview = asks && notify && ready
  const preview = () => mayPreview && setPreviewing(true)
  useAltKey("KeyP", preview)
  usePageActions(
    {
      title: t`Update`,
      actions: mayPreview ? [{ id: "update-preview", label: t`Preview e-mail`, keys: `${alt} p`, run: preview }] : [],
    },
    false
  )
  const post = () => {
    if (!ready) return
    postUpdate.mutate(
      { id: i.id, body: draft.body.trim(), state, ...(asks ? { notify } : {}) },
      {
        onSuccess: () => {
          onDraft({ body: "" })
          setChoice(undefined)
          toast(closing ? text.incident[state] : t`Update posted`)
        },
      }
    )
  }
  return (
    <section aria-label={t`New update`} className="flex flex-col gap-3">
      <Choices
        label={t`State`}
        value={state}
        options={states.map((s) => [s, text.incident[s]] as const)}
        onChange={(s) => onDraft({ ...draft, state: s })}
      />
      <InputGroup>
        <InputGroupTextarea
          ref={input}
          value={draft.body}
          rows={4}
          maxLength={5000}
          className="max-h-80"
          aria-label={t`Update text`}
          placeholder={t`What do customers need to know?`}
          onChange={(e) => onDraft({ ...draft, body: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              post()
            } else if (e.key === "Escape") e.currentTarget.blur()
          }}
        />
        <InputGroupAddon align="block-end" className="flex-wrap">
          {asks && (
            <NotifyField
              page={page}
              components={i.components.map((c) => c.component_id)}
              checked={notify}
              onChange={setChoice}
            />
          )}
          {asks && notify && (
            <Button
              variant="ghost"
              size="sm"
              className="ms-auto"
              disabled={!ready}
              title={`${alt} P`}
              onClick={preview}
            >
              <MailIcon data-icon="inline-start" />
              <Trans>Preview e-mail</Trans>
            </Button>
          )}
          <Button
            size="sm"
            className={asks && notify ? undefined : "ms-auto"}
            disabled={!ready}
            title={`${mod}↵`}
            onClick={post}
          >
            {postUpdate.isPending && <Spinner data-icon="inline-start" />}
            {closing ? (
              i.kind === "maintenance" ? (
                <Trans>Complete maintenance</Trans>
              ) : (
                <Trans>Resolve incident</Trans>
              )
            ) : i.published_at ? (
              <Trans>Publish update</Trans>
            ) : (
              <Trans>Add to the draft</Trans>
            )}
          </Button>
        </InputGroupAddon>
      </InputGroup>
      <ErrorAlert error={postUpdate.error} />
      {previewing && (
        <NoticePreview
          pageId={page.id}
          incidentId={i.id}
          update={{ body: draft.body.trim(), state, notify }}
          onClose={() => setPreviewing(false)}
        />
      )}
    </section>
  )
}
