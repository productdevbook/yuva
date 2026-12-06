import { Trans, useLingui } from "@lingui/react/macro"
import { ImageUpIcon, Trash2Icon } from "lucide-react"
import { useRef, useState } from "react"

import { BulkFailures, type BulkFailure } from "@/components/BulkFailures"
import { ErrorAlert } from "@/components/ErrorAlert"
import { IconButton } from "@/components/IconButton"
import { PanelDialog } from "@/components/PanelDialog"
import { SelectionBar } from "@/components/SelectionBar"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { DeleteImage } from "@/features/designs/designer/DeleteImage"
import { useImageErrorText } from "@/features/designs/designer/imageErrors"
import { useBulkImages, useImages, useUploadImage } from "@/features/designs/designQueries"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useSelection } from "@/hooks/use-selection"
import type { EmailImage } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatBytes } from "@/lib/format"
import { cn } from "@/lib/utils"

export function ImageLibrary({
  current,
  onPick,
  onClose,
  finalFocus,
}: {
  current?: string
  onPick: (image: EmailImage) => void
  onClose: () => void
  finalFocus: () => HTMLElement | boolean
}) {
  const { t, i18n } = useLingui()
  const errorText = useImageErrorText()
  const images = useImages()
  const upload = useUploadImage()
  const bulk = useBulkImages()
  const input = useRef<HTMLInputElement>(null)
  const [confirm, dialog] = useConfirm()
  const [problem, setProblem] = useState("")
  const [over, setOver] = useState(false)
  const [deleting, setDeleting] = useState<EmailImage | null>(null)
  const [failed, setFailed] = useState<BulkFailure[]>([])
  const items = images.data?.pages.flatMap((p) => p.items) ?? []
  const selection = useSelection(items.map((i) => i.id))
  const picking = selection.count > 0
  const n = selection.count
  const send = async (files: File[]) => {
    setProblem("")
    for (const file of files) {
      try {
        const image = await upload.mutateAsync(file)
        if (files.length === 1) onPick(image)
      } catch (err) {
        return setProblem(`${file.name}: ${errorText(err)}`)
      }
    }
  }
  const removeChosen = () =>
    confirm({
      title: <Trans>Delete the selected images ({n})?</Trans>,
      description: <Trans>Their addresses stop working at once.</Trans>,
      confirm: <Trans>Delete</Trans>,
      run: () =>
        bulk.mutate(
          { ids: selection.chosen, action: "delete" },
          {
            onSuccess: (r) => {
              setFailed(r.failed)
              selection.stop()
            },
            onError: (e) => setProblem(errorText(e)),
          }
        ),
    })
  return (
    <PanelDialog
      title={<Trans>Images</Trans>}
      description={
        <Trans>
          PNG, JPEG, GIF or WebP up to 10 MB. Uploads are made at most 1,200 pixels wide and lose their location and
          camera details. SVG files are not allowed.
        </Trans>
      }
      onClose={onClose}
      finalFocus={finalFocus}
      className="sm:max-w-3xl"
    >
      <div
        className={cn(
          "flex flex-col gap-4 rounded-lg",
          over && "outline-2 outline-offset-4 outline-ring outline-dashed"
        )}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          void send([...e.dataTransfer.files])
        }}
      >
        <input
          ref={input}
          hidden
          type="file"
          multiple
          accept="image/png,image/jpeg,image/gif,image/webp"
          onChange={(e) => {
            void send([...(e.target.files ?? [])])
            e.target.value = ""
          }}
        />
        {picking ? (
          <SelectionBar selection={selection}>
            <Button variant="destructive" disabled={bulk.isPending} onClick={removeChosen}>
              <Trash2Icon data-icon="inline-start" />
              <Trans>Delete</Trans>
            </Button>
          </SelectionBar>
        ) : (
          <Button
            variant="outline"
            className="self-start"
            disabled={upload.isPending}
            onClick={() => input.current?.click()}
          >
            {upload.isPending ? <Spinner data-icon="inline-start" /> : <ImageUpIcon data-icon="inline-start" />}
            {upload.isPending ? <Trans>Uploading…</Trans> : <Trans>Upload images, or drop them here</Trans>}
          </Button>
        )}
        <ErrorAlert error={problem || images.error} />
        <ul className="grid max-h-[55svh] grid-cols-2 gap-4 overflow-y-auto p-1 sm:grid-cols-4">
          {images.isPending &&
            Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="aspect-square w-full" />)}
          {items.map((img) => {
            const name = img.filename
            const on = picking ? selection.has(img.id) : current === img.id
            return (
              <li key={img.id} className="flex min-w-0 flex-col gap-1 text-xs">
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={name}
                  className="aspect-square rounded-md border bg-muted p-1 outline-none hover:border-ring focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-ring"
                  onClick={(e) => (picking ? selection.toggle(img.id, e.shiftKey) : onPick(img))}
                >
                  <img src={img.url} alt="" loading="lazy" className="size-full object-contain" />
                </button>
                <span className="flex items-center gap-1.5">
                  <Checkbox
                    aria-label={t`Select ${name}`}
                    checked={selection.has(img.id)}
                    onCheckedChange={(_, { event }) =>
                      selection.toggle(img.id, event instanceof MouseEvent && event.shiftKey)
                    }
                  />
                  <span className="min-w-0 flex-1 truncate" title={name}>
                    {name}
                  </span>
                  <IconButton size="icon-xs" label={t`Delete ${name}`} onClick={() => setDeleting(img)}>
                    <Trash2Icon />
                  </IconButton>
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {img.width}×{img.height} · {formatBytes(img.size_bytes, i18n.locale)}
                </span>
              </li>
            )
          })}
        </ul>
        {!images.isPending && items.length === 0 && (
          <p className="text-sm text-muted-foreground">
            <Trans>No images yet. Upload the first one.</Trans>
          </p>
        )}
        <MoreButton query={images} />
      </div>
      {deleting && <DeleteImage image={deleting} onClose={() => setDeleting(null)} />}
      <BulkFailures
        failed={failed}
        name={(id) => items.find((i) => i.id === id)?.filename}
        onClose={() => setFailed([])}
      />
      {dialog}
    </PanelDialog>
  )
}
