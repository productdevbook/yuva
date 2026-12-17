import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { PanelDialog } from "@/components/PanelDialog"
import { PickSelect } from "@/components/PickSelect"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { useAddIssue, useIssueIntegrations, type IssueSubject } from "@/features/linking/queries"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

function NoTracker({ onClose }: { onClose: () => void }) {
  const { canManage } = useSession()
  return (
    <PanelDialog
      title={<Trans>Link an issue</Trans>}
      description={
        canManage ? (
          <Trans>
            No tracker is connected yet. Connect GitHub or Linear in{" "}
            <Link to="/settings/issue-trackers" className="underline" onClick={onClose}>
              the settings
            </Link>
            .
          </Trans>
        ) : (
          <Trans>No tracker is connected yet. Ask an owner or admin to connect GitHub or Linear.</Trans>
        )
      }
      onClose={onClose}
    >
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          <Trans>Close</Trans>
        </Button>
      </DialogFooter>
    </PanelDialog>
  )
}

export function IssueDialog({
  subject,
  draft,
  create,
  onClose,
}: {
  subject: IssueSubject
  draft: { title: string; body: string }
  create: boolean
  onClose: () => void
}) {
  const { t } = useLingui()
  const integrations = useIssueIntegrations()
  const add = useAddIssue(subject)
  const idea = subject.kind === "idea"
  const [picked, setPicked] = useState("")
  const [title, setTitle] = useState(draft.title)
  const [body, setBody] = useState(draft.body)
  const [target, setTarget] = useState("")
  const [url, setUrl] = useState("")
  const items = integrations.data ?? []
  const tracker = items.find((i) => i.id === picked) ?? items[0]
  const linear = tracker?.provider === "linear"
  if (integrations.isSuccess && !tracker) return <NoTracker onClose={onClose} />
  const submit = () => {
    if (!tracker) return
    const base = { integration_id: tracker.id }
    add.mutate(
      create
        ? { ...base, title: title.trim(), body: body.trim() || undefined, target: target.trim() || undefined }
        : { ...base, url: url.trim() },
      {
        onSuccess: ({ key }) => {
          toast(create ? t`Created ${key}` : t`Linked ${key}`)
          onClose()
        },
      }
    )
  }
  return (
    <LinkForm
      title={create ? <Trans>Create an issue</Trans> : <Trans>Link an issue</Trans>}
      description={
        create && idea ? (
          <Trans>
            Creates an issue in your tracker and links it to this idea. Only the text below is sent, with a link back to
            the idea.
          </Trans>
        ) : create ? (
          <Trans>
            Creates an issue in your tracker and links it to this feedback. Only the text below is sent, with a link
            back to the conversation; the customer's name and address stay here.
          </Trans>
        ) : idea ? (
          <Trans>Paste the address of an existing issue to show it on this idea.</Trans>
        ) : (
          <Trans>Paste the address of an existing issue. Its state then sets the progress the customer sees.</Trans>
        )
      }
      submit={create ? <Trans>Create issue</Trans> : <Trans>Link issue</Trans>}
      busy={add.isPending}
      ready={!!tracker && !!(create ? title : url).trim()}
      error={add.error ?? integrations.error}
      onSubmit={submit}
      onClose={onClose}
    >
      {items.length > 1 && (
        <LinkField id="issue-tracker" label={<Trans>Tracker</Trans>}>
          <PickSelect
            id="issue-tracker"
            label={t`Tracker`}
            value={tracker?.id ?? ""}
            options={items.map((i) => [i.id, `${i.name} · ${i.provider === "github" ? "GitHub" : "Linear"}`])}
            onChange={setPicked}
          />
        </LinkField>
      )}
      {create ? (
        <>
          <LinkField id="issue-title" label={<Trans>Title</Trans>}>
            <Input id="issue-title" maxLength={256} value={title} onChange={(e) => setTitle(e.target.value)} />
          </LinkField>
          <LinkField id="issue-body" label={<Trans>Description</Trans>} hint={<Trans>Markdown works.</Trans>}>
            <Textarea
              id="issue-body"
              maxLength={20000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="max-h-64"
            />
          </LinkField>
          <LinkField
            id="issue-target"
            label={<Trans>Where</Trans>}
            hint={linear ? <Trans>A team key such as ENG.</Trans> : <Trans>As owner/repo.</Trans>}
          >
            <Input
              id="issue-target"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder={tracker?.default_target ?? (linear ? "ENG" : "owner/repo")}
              autoCapitalize="off"
              spellCheck={false}
            />
          </LinkField>
        </>
      ) : (
        <LinkField
          id="issue-url"
          label={<Trans>Issue address</Trans>}
          hint={<Trans>An issue URL, owner/repo#12 or ENG-123.</Trans>}
        >
          <Input
            id="issue-url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            autoCapitalize="off"
            spellCheck={false}
          />
        </LinkField>
      )}
    </LinkForm>
  )
}
