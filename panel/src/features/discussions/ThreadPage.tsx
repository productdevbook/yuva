import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { BackButton } from "@/components/BackButton"
import { Page } from "@/components/Page"
import { Input } from "@/components/ui/input"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { THREAD_KEYS } from "@/features/discussions/keys"
import { useDiscussion, useUpdateDiscussion } from "@/features/discussions/queries"
import { Thread } from "@/features/discussions/Thread"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { Opening } from "@/features/public/writing/Opening"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Discussion } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { usePageActions, type PageAction } from "@/lib/pageActions"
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
  onBack,
  view,
  buttons,
  aside,
  after,
}: {
  id: string
  from: string
  onBack: () => void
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
  useHotkeys({ Escape: onBack })
  const d = data?.discussion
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
      ]
    : []
  usePageActions({ title: from, actions: [...look, ...change] })
  if (!d) return <Opening title={from} onBack={onBack} error={error} onRetry={() => void refetch()} />
  return (
    <Page
      title={d.title}
      back={<BackButton onClick={onBack}>{from}</BackButton>}
      actions={
        <>
          {buttons?.(d)}
          <ActionMenu keys groups={[look, change]} />
        </>
      }
    >
      <div className="flex flex-col gap-8 lg:flex-row">
        <div className="flex min-w-0 max-w-3xl flex-1 flex-col gap-8">
          <Thread discussion={d} posts={data.posts} />
          {after?.(d)}
        </div>
        <aside className="flex shrink-0 flex-col gap-6 lg:w-72">{aside(d)}</aside>
      </div>
      {naming && <TitleForm d={d} onClose={() => setNaming(false)} />}
    </Page>
  )
}
