import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { ConfirmButton } from "@/components/SettingsBlocks"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SubmitRow } from "@/components/SubmitRow"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { audienceInput } from "@/features/broadcasts/audience"
import { useSavedAudienceMutations, useSavedAudiences } from "@/features/broadcasts/broadcastQueries"
import { TextField } from "@/features/settings/inputs"
import { ApiError, type BroadcastAudience, type SavedAudience } from "@/lib/api"
import { toast } from "@/lib/toast"

const MAX_SAVED = 100

function useRefusal(error: unknown) {
  const { t } = useLingui()
  const code = error instanceof ApiError ? error.code : undefined
  if (code === "audience_taken") return t`Another saved audience of this inbox has this name.`
  if (code === "limit_reached") return t`An inbox has at most ${MAX_SAVED} saved audiences. Delete one first.`
  return error
}

function Rename({ a, onDone }: { a: SavedAudience; onDone: () => void }) {
  const { t } = useLingui()
  const { rename } = useSavedAudienceMutations(a.inbox_id)
  const [name, setName] = useState(a.name)
  const refusal = useRefusal(rename.error)
  const typed = name.trim()
  return (
    <form
      className="flex w-full flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (typed === a.name) return onDone()
        rename.mutate({ id: a.id, name: typed }, { onSuccess: onDone })
      }}
    >
      <Input
        autoFocus
        dir="auto"
        aria-label={t`Name`}
        maxLength={100}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <ErrorAlert error={refusal} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={!typed || rename.isPending}>
          <Trans>Save</Trans>
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onDone}>
          <Trans>Cancel</Trans>
        </Button>
      </div>
    </form>
  )
}

export function SavedList({
  inboxId,
  noLists,
  onUse,
}: {
  inboxId: string
  noLists?: boolean
  onUse: (a: BroadcastAudience) => void
}) {
  const { t } = useLingui()
  const saved = useSavedAudiences(inboxId)
  const { remove } = useSavedAudienceMutations(inboxId)
  const [renaming, setRenaming] = useState<string | null>(null)
  return (
    <>
      {saved.isPending && <RowSkeletons count={3} />}
      {!saved.data && <ErrorAlert error={saved.error} onRetry={() => void saved.refetch()} />}
      {saved.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          <Trans>No saved audiences yet</Trans>
        </p>
      )}
      {!!saved.data?.length && (
        <ul className="-m-1 flex max-h-[60svh] flex-col divide-y overflow-y-auto p-1">
          {saved.data.map(({ name, ...a }) => {
            const refused = noLists && a.audience.list_ids.length > 0
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-2 py-2">
                {renaming === a.id ? (
                  <Rename a={{ ...a, name }} onDone={() => setRenaming(null)} />
                ) : (
                  <>
                    <span className="min-w-32 flex-1 text-sm wrap-anywhere" dir="auto">
                      {name}
                      {refused && (
                        <span className="block text-[13px] text-muted-foreground">
                          <Trans>Its lists would be lost: this e-mail is not sent to lists.</Trans>
                        </span>
                      )}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={refused}
                      onClick={() => {
                        onUse(a.audience)
                      }}
                    >
                      <Trans>Use</Trans>
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setRenaming(a.id)}>
                      <Trans>Rename</Trans>
                    </Button>
                    <ConfirmButton
                      variant="ghost"
                      title={t`Delete “${name}”?`}
                      description={<Trans>Broadcasts that used it keep their copy.</Trans>}
                      confirm={<Trans>Delete</Trans>}
                      run={() => remove.mutateAsync(a.id)}
                    >
                      <Trans>Delete</Trans>
                    </ConfirmButton>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

export function SavedAudiencesDialog({
  inboxId,
  noLists,
  onUse,
  onClose,
}: {
  inboxId: string
  noLists?: boolean
  onUse: (a: BroadcastAudience) => void
  onClose: () => void
}) {
  return (
    <PanelDialog
      title={<Trans>Use a saved audience</Trans>}
      description={<Trans>It is copied here. Renaming or deleting a saved audience changes no broadcast.</Trans>}
      onClose={onClose}
    >
      <SavedList
        inboxId={inboxId}
        noLists={noLists}
        onUse={(a) => {
          onUse(a)
          onClose()
        }}
      />
      <Button variant="outline" className="self-end" onClick={onClose}>
        <Trans>Close</Trans>
      </Button>
    </PanelDialog>
  )
}

export function SaveAudienceDialog({
  inboxId,
  audience,
  onClose,
}: {
  inboxId: string
  audience: BroadcastAudience
  onClose: () => void
}) {
  const { t } = useLingui()
  const { create } = useSavedAudienceMutations(inboxId)
  const [name, setName] = useState("")
  const refusal = useRefusal(create.error)
  return (
    <PanelDialog
      title={<Trans>Save this audience</Trans>}
      description={
        <Trans>
          It keeps the lists, conditions, rules and languages chosen here, for other broadcasts of this inbox.
        </Trans>
      }
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          create.mutate(
            { inbox_id: inboxId, name: name.trim(), audience: audienceInput(audience) },
            {
              onSuccess: () => {
                toast(t`Saved`)
                onClose()
              },
            }
          )
        }}
      >
        <TextField
          id="audience-name"
          label={<Trans>Name</Trans>}
          autoFocus
          maxLength={100}
          value={name}
          onChange={setName}
        />
        <ErrorAlert error={refusal} />
        <SubmitRow submit={<Trans>Save</Trans>} busy={create.isPending} ready={!!name.trim()} onCancel={onClose} />
      </form>
    </PanelDialog>
  )
}
