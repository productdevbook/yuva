import { Trans } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { useImageErrorText } from "@/features/designs/designer/imageErrors"
import { designLink, useDeleteImage } from "@/features/designs/designQueries"
import { ApiError, type EmailImage, type EmailImageProblem } from "@/lib/api"

export function DeleteImage({ image, onClose }: { image: EmailImage; onClose: () => void }) {
  const remove = useDeleteImage()
  const errorText = useImageErrorText()
  const err = remove.error instanceof ApiError ? remove.error : null
  const used =
    err?.code === "image_in_use" ? ((err.body as EmailImageProblem | undefined)?.used_by?.designs ?? []) : null
  const sent = err?.code === "image_sent"
  return (
    <PanelDialog
      title={used ? <Trans>This image is in use</Trans> : <Trans>Delete this image?</Trans>}
      description={
        used ? (
          <Trans>Take it out of these designs first, or archive them:</Trans>
        ) : sent ? (
          <Trans>
            This image went out in a broadcast. If you delete it, people who open that mail see a broken image.
          </Trans>
        ) : (
          <Trans>Its address stops working at once.</Trans>
        )
      }
      onClose={onClose}
    >
      {used && (
        <ul className="flex flex-col gap-1 text-sm">
          {used.map((d) => (
            <li key={d.id}>
              <Link to={designLink(d.id)} className="underline underline-offset-4">
                {d.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {remove.error && !used && !sent && <ErrorAlert error={errorText(remove.error)} />}
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {used ? <Trans>Close</Trans> : <Trans>Cancel</Trans>}
        </Button>
        {!used && (
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => remove.mutate({ id: image.id, force: sent }, { onSuccess: onClose })}
          >
            {sent ? <Trans>Delete anyway</Trans> : <Trans>Delete</Trans>}
          </Button>
        )}
      </DialogFooter>
    </PanelDialog>
  )
}
