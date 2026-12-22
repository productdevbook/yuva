import { Trans, useLingui } from "@lingui/react/macro"
import { useQueryClient } from "@tanstack/react-query"
import { PaperclipIcon, PlusIcon, XIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { CardHeading, CardRow } from "@/components/SettingsCard"
import { ConfirmButton } from "@/components/SettingsBlocks"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { MAX_FILES } from "@/features/conversation/composer/files"
import { useChange } from "@/features/settings/queries"
import { api, ApiError, unwrap, type SavedFile } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { formatBytes } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useUnsaved } from "@/lib/unsaved"
import { uploadFile } from "@/lib/uploadFile"
import { newId } from "@/lib/utils"

export type SavedFilesOwner = { kind: "canned-replies" | "macros"; id: string }

type Upload = { key: string; name: string; size: number; sent: number; error?: unknown; stop?: () => void }

const FULL = "full"

const pathOf = (o: SavedFilesOwner) => `/v1/${o.kind}/${encodeURIComponent(o.id)}/files`

function useUploads(owner: SavedFilesOwner, held: number) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const [uploads, setUploads] = useState<Upload[]>([])
  const running = useRef(new Set<AbortController>())
  useEffect(() => {
    const now = running.current
    return () => now.forEach((ctl) => ctl.abort())
  }, [])
  const change = (key: string, patch: Partial<Upload>) =>
    setUploads((all) => all.map((u) => (u.key === key ? { ...u, ...patch } : u)))
  const drop = (key: string) => setUploads((all) => all.filter((u) => u.key !== key))
  const active = uploads.filter((u) => !u.error).length
  const start = (file: File, fits: boolean) => {
    const key = newId()
    const entry = { key, name: file.name, size: file.size, sent: 0 }
    if (!fits) return setUploads((all) => [...all, { ...entry, error: FULL }])
    const ctl = new AbortController()
    running.current.add(ctl)
    setUploads((all) => [...all, { ...entry, stop: () => ctl.abort() }])
    uploadFile<SavedFile>(pathOf(owner), file, { signal: ctl.signal, onProgress: (sent) => change(key, { sent }) })
      .then(() =>
        qc.invalidateQueries({ queryKey: owner.kind === "macros" ? keys.macros(ws) : keys.cannedReplies(ws) })
      )
      .then(
        () => drop(key),
        (error: unknown) => (ctl.signal.aborted ? drop(key) : change(key, { error, stop: undefined }))
      )
      .finally(() => running.current.delete(ctl))
  }
  return {
    uploads,
    active,
    drop,
    add: (files: File[]) => files.forEach((f, i) => start(f, held + active + i < MAX_FILES)),
  }
}

function UploadRow({ u, onDismiss }: { u: Upload; onDismiss: () => void }) {
  const { t, i18n } = useLingui()
  const errorText = useErrorText()
  const { name } = u
  const full = u.error === FULL || (u.error instanceof ApiError && u.error.code === "validation_failed")
  const percent = Math.floor(u.sent * 100)
  return (
    <CardRow>
      <PaperclipIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate" dir="auto">
          {name}
        </span>
        {u.error ? (
          <span role="alert" className="text-[13px] text-destructive">
            {full ? <Trans>It holds 10 files, the most allowed. Remove one to add another.</Trans> : errorText(u.error)}
          </span>
        ) : (
          <Progress value={percent} aria-label={t`Upload of ${name}`} />
        )}
      </div>
      {!u.error && (
        <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">
          {formatBytes(u.size, i18n.locale)}
        </span>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="max-sm:size-10"
        aria-label={t`Remove ${name}`}
        onClick={u.stop ?? onDismiss}
      >
        <XIcon />
      </Button>
    </CardRow>
  )
}

function FileRow({ owner, file }: { owner: SavedFilesOwner; file: SavedFile }) {
  const { t, i18n } = useLingui()
  const { workspaceId: ws } = useSession()
  const { filename: name, id: savedFileId } = file
  const remove = useChange(
    () =>
      owner.kind === "macros"
        ? unwrap(
            api.DELETE("/v1/macros/{macroId}/files/{savedFileId}", {
              params: { path: { macroId: owner.id, savedFileId } },
            })
          )
        : unwrap(
            api.DELETE("/v1/canned-replies/{cannedReplyId}/files/{savedFileId}", {
              params: { path: { cannedReplyId: owner.id, savedFileId } },
            })
          ),
    owner.kind === "macros" ? keys.macros(ws) : keys.cannedReplies(ws)
  )
  return (
    <CardRow>
      <PaperclipIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <a
        className="min-w-0 flex-1 truncate underline-offset-4 hover:underline"
        dir="auto"
        download={name}
        href={`${pathOf(owner)}/${encodeURIComponent(savedFileId)}?workspace_id=${encodeURIComponent(ws)}`}
      >
        {name}
      </a>
      <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">
        {formatBytes(file.size_bytes, i18n.locale)}
      </span>
      <ConfirmButton
        variant="ghost"
        title={t`Remove ${name}?`}
        description={<Trans>Messages already sent keep their copy.</Trans>}
        confirm={<Trans>Remove</Trans>}
        run={() => remove.mutateAsync()}
      >
        <Trans>Remove</Trans>
      </ConfirmButton>
    </CardRow>
  )
}

export function SavedFiles({
  owner,
  files,
  onUploading,
}: {
  owner: SavedFilesOwner
  files: SavedFile[]
  onUploading?: (on: boolean) => void
}) {
  const { uploads, active, add, drop } = useUploads(owner, files.length)
  const input = useRef<HTMLInputElement>(null)
  const full = files.length + active >= MAX_FILES
  const busy = active > 0
  useUnsaved(busy)
  useEffect(() => {
    onUploading?.(busy)
    return () => onUploading?.(false)
  }, [busy, onUploading])
  return (
    <div className="flex min-w-0 flex-col">
      <div className="px-4 py-3 sm:px-[18px]">
        <CardHeading
          title={<Trans>Attachments</Trans>}
          text={<Trans>Added to the message when it is inserted. Files are added and removed at once.</Trans>}
        />
      </div>
      <div className="border-t [&>*:first-child]:border-t-0">
        {files.map((f) => (
          <FileRow key={f.id} owner={owner} file={f} />
        ))}
        {uploads.map((u) => (
          <UploadRow key={u.key} u={u} onDismiss={() => drop(u.key)} />
        ))}
        <CardRow>
          {full ? (
            <span className="text-[13px] text-muted-foreground">
              <Trans>It holds 10 files, the most allowed. Remove one to add another.</Trans>
            </span>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="-ms-2 max-sm:h-10"
              onClick={() => input.current?.click()}
            >
              <PlusIcon data-icon="inline-start" />
              <Trans>Attach files</Trans>
            </Button>
          )}
        </CardRow>
      </div>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          add(Array.from(e.target.files ?? []))
          e.target.value = ""
        }}
      />
    </div>
  )
}
