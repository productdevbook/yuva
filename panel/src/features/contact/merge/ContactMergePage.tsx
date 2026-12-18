import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, GitMergeIcon } from "lucide-react"
import { useState } from "react"
import { useRoute, useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { Page } from "@/components/Page"
import { Side } from "@/components/Side"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { MergeMoves } from "@/features/contact/merge/MergeMoves"
import { MergeResult, NextDuplicates } from "@/features/contact/merge/MergeResult"
import { MergeValues } from "@/features/contact/merge/MergeValues"
import { usePersonName } from "@/features/contact/name"
import { useDuplicates } from "@/features/contact/pairs"
import { useContact, useMergeContact } from "@/features/contact/queries"
import type { Contact } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { usePageActions } from "@/lib/pageActions"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

function Merge({ keep, gone }: { keep: Contact; gone: Contact }) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const { replace } = useRouter()
  const name = usePersonName()
  const merge = useMergeContact(keep.id)
  const [confirm, dialog] = useConfirm()
  const [prefer, setPrefer] = useState<Set<string>>(() => new Set())
  const pick = (key: string, theirs: boolean) =>
    setPrefer((old) => {
      const next = new Set(old)
      if (theirs) next.add(key)
      else next.delete(key)
      return next
    })
  const pairs = useDuplicates().pairs.filter(
    (p) => ![keep.id, gone.id].includes(p.a.id) && ![keep.id, gone.id].includes(p.b.id)
  )
  const kept = name(keep)
  const left = name(gone)
  const keepFrom = keep.inboxes.map((i) => i.name).join(", ")
  const goneFrom = gone.inboxes.map((i) => i.name).join(", ")
  const keptLabel = keepFrom ? `${kept} (${keepFrom})` : kept
  const leftLabel = goneFrom ? `${left} (${goneFrom})` : left
  const swap = () => void replace(`/contacts/${gone.id}/merge/${keep.id}`, { block: false })
  const ask = () =>
    confirm({
      title: (
        <Trans>
          Merge {leftLabel} into {keptLabel}?
        </Trans>
      ),
      description: <Trans>{leftLabel} is deleted. This cannot be undone.</Trans>,
      confirm: <Trans>Merge</Trans>,
      run: () =>
        merge.mutate(
          { sourceId: gone.id, prefer: [...prefer] },
          {
            onSuccess: () => {
              toast(t`Merged`)
              void replace(`/contacts/${keep.id}`, { block: false })
            },
          }
        ),
    })
  usePageActions({
    title: t`Merge people`,
    actions: [
      ...(canManage ? [{ id: "merge-run", label: t`Merge`, run: ask }] : []),
      { id: "merge-swap", label: t`Swap which one stays`, run: swap },
    ],
  })
  return (
    <Page
      crumbs={{
        trail: [
          { label: <Trans>People</Trans>, to: "/contacts" },
          { label: kept, to: `/contacts/${keep.id}` },
        ],
        name: <Trans>Merge</Trans>,
        badges: (
          <span className="rounded-full bg-destructive/10 px-2 text-xs leading-5 font-medium text-destructive">
            <Trans>Cannot be undone</Trans>
          </span>
        ),
      }}
      title={
        <span className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <GitMergeIcon className="size-5" aria-hidden />
          </span>
          <Trans>Merge people</Trans>
        </span>
      }
      meta={
        keep.name && keep.name === gone.name ? (
          <span>
            <Trans>Two entries for {kept} · the same name</Trans>
          </span>
        ) : undefined
      }
      actions={
        <>
          <LinkButton variant="outline" to={`/contacts/${keep.id}`}>
            <Trans>Cancel</Trans>
          </LinkButton>
          <Button disabled={!canManage || merge.isPending} onClick={ask}>
            <CheckIcon data-icon="inline-start" />
            <Trans>Merge…</Trans>
          </Button>
        </>
      }
      aside={
        <>
          <MergeResult keep={keep} gone={gone} prefer={prefer} />
          <Side title={<Trans>Who can merge</Trans>}>
            <p className="text-muted-foreground">
              <Trans>Owners and admins.</Trans>
            </p>
          </Side>
          <Side title={<Trans>After merging</Trans>}>
            <p className="text-muted-foreground">
              <Trans>
                Sign-ins and mail for the addresses and ids of {left} now find {kept} and add to their history.
              </Trans>
            </p>
          </Side>
          <NextDuplicates pairs={pairs} />
        </>
      }
    >
      <p className="text-sm">
        <Trans>
          All of this moves from <strong className="font-medium">{leftLabel}</strong> to{" "}
          <strong className="font-medium">{keptLabel}</strong>, and {leftLabel} is deleted. This cannot be undone.
        </Trans>
      </p>
      {!canManage && (
        <Alert>
          <AlertDescription>
            <Trans>Only owners and admins can merge people.</Trans>
          </AlertDescription>
        </Alert>
      )}
      <ErrorAlert error={merge.error} />
      <MergeValues keep={keep} gone={gone} onSwap={swap} prefer={prefer} onPick={pick} />
      <MergeMoves keep={keep} gone={gone} />
      {dialog}
    </Page>
  )
}

export function ContactMergePage() {
  const { t } = useLingui()
  const { contactId, otherId } = useRoute("contacts-contactId-merge-otherId").params
  const keep = useContact(contactId)
  const gone = useContact(otherId)
  if (keep.data && gone.data) return <Merge key={`${contactId}:${otherId}`} keep={keep.data} gone={gone.data} />
  const error = keep.error ?? gone.error
  return (
    <Page title={error ? t`Merge people` : <Skeleton className="h-10 w-56" />}>
      <ErrorAlert error={error} onRetry={() => void (keep.error ? keep.refetch() : gone.refetch())} />
    </Page>
  )
}
