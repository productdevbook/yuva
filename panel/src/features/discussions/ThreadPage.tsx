import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { HourglassIcon } from "lucide-react"
import { useState } from "react"

import { Input } from "@/components/ui/input"
import { NewConversation } from "@/features/compose/NewConversation"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { THREAD_KEYS } from "@/features/discussions/keys"
import { useDiscussion, useModerate, useUpdateDiscussion } from "@/features/discussions/queries"
import { Thread } from "@/features/discussions/Thread"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { Callout } from "@/features/public/Callout"
import { ItemFrame, ItemTitle } from "@/features/public/ItemFrame"
import { Opening } from "@/features/public/writing/Opening"
import { useAltKey } from "@/hooks/use-alt-key"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Discussion } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { alt } from "@/lib/shortcuts"
import { toast } from "@/lib/toast"

function TitleForm({ d, onClose }: { d: Discussion; onClose: () => void }) {
  const update = useUpdateDiscussion(d.id)
  const [title, setTitle] = useState(d.title)
  const value = title.trim()
  return (
    <LinkForm
      title={<Trans>Edit the title</Trans>}
      submit={<Trans>Save</Trans>}
      busy={update.isPending}
      ready={value.length >= 3 && value !== d.title}
      error={update.error}
      onSubmit={() => update.mutate({ title: value }, { onSuccess: onClose })}
      onClose={onClose}
    >
      <LinkField id="thread-title" label={<Trans>Title</Trans>}>
        <Input id="thread-title" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
      </LinkField>
    </LinkForm>
  )
}

export function ThreadPage({
  id,
  from,
  place,
  onBack,
  view,
  badges,
  meta,
  before,
  buttons,
  aside,
  after,
}: {
  id: string
  from: string
  place: string
  onBack: () => void
  badges?: (d: Discussion) => React.ReactNode
  meta?: (d: Discussion) => React.ReactNode
  before?: (d: Discussion) => React.ReactNode
  view: (d: Discussion) => PageAction[]
  buttons?: (d: Discussion) => React.ReactNode
  aside: (d: Discussion) => React.ReactNode
  after?: (d: Discussion) => React.ReactNode
}) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const { data, error, refetch } = useDiscussion(id)
  const update = useUpdateDiscussion(id)
  const [naming, setNaming] = useState(false)
  const [privately, setPrivately] = useState(false)
  const moderate = useModerate()
  useHotkeys({ Escape: onBack })
  const d = data?.discussion
  const hideable = d?.state === "published" || d?.state === "hidden"
  const toggleHidden = () => {
    if (!d || !hideable) return
    const hidden = d.state === "hidden"
    moderate.mutate(
      { postId: d.opening_post_id, to: hidden ? "published" : "hidden" },
      {
        onSuccess: () => void toast(hidden ? t`Shown to readers` : t`Hidden from readers`),
        onError: (e) => void toast(errorText(e)),
      }
    )
  }
  const contactId = d?.author.contact_id
  useAltKey("KeyH", toggleHidden)
  useAltKey("KeyC", () => contactId && setPrivately(true))
  const look = d ? view(d) : []
  const change: PageAction[] = d
    ? [
        { id: "thread-title", label: t`Edit the title`, keys: THREAD_KEYS.title, run: () => setNaming(true) },
        {
          id: "thread-lock",
          label: d.locked ? t`Unlock` : t`Lock`,
          keys: THREAD_KEYS.lock,
          run: () =>
            update.mutate(
              { locked: !d.locked },
              {
                onSuccess: (x) => void toast(x.locked ? t`Locked` : t`Unlocked`),
                onError: (e) => void toast(errorText(e)),
              }
            ),
        },
        ...(hideable
          ? [
              {
                id: "thread-hide",
                label: d.state === "hidden" ? t`Show to readers` : t`Hide from readers`,
                keys: `${alt} h`,
                run: toggleHidden,
              },
            ]
          : []),
        ...(contactId
          ? [
              {
                id: "thread-private",
                label: t`Turn into a private conversation`,
                keys: `${alt} c`,
                run: () => setPrivately(true),
              },
            ]
          : []),
      ]
    : []
  usePageActions({ title: from, actions: [...look, ...change] })
  if (!d) return <Opening title={from} onBack={onBack} error={error} onRetry={() => void refetch()} />
  const pending = d.pending_posts ?? 0
  return (
    <ItemFrame
      place={{ to: place, label: from }}
      title={d.title}
      badges={badges?.(d)}
      actions={
        <>
          {buttons?.(d)}
          <ActionMenu keys groups={[look, change]} />
        </>
      }
      aside={aside(d)}
    >
      <ItemTitle title={d.title} meta={meta?.(d)} />
      {pending > 0 && (
        <Callout
          icon={<HourglassIcon />}
          title={<Plural value={pending} one="# post waits for your approval" other="# posts wait for your approval" />}
        >
          <Trans>Readers see it once you approve it.</Trans>
        </Callout>
      )}
      {before?.(d)}
      <Thread discussion={d} posts={data.posts} />
      {after?.(d)}
      {naming && <TitleForm d={d} onClose={() => setNaming(false)} />}
      {privately && contactId && (
        <NewConversation contactId={contactId} subject={d.title} onClose={() => setPrivately(false)} />
      )}
    </ItemFrame>
  )
}
