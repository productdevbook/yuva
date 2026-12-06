import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { MailFrame } from "@/components/mail/MailFrame"
import { PanelDialog } from "@/components/PanelDialog"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { Toggle } from "@/components/ui/toggle"
import { useDesignPreview, type DesignPick } from "@/features/conversation/design"
import { useDebounced } from "@/hooks/use-debounced"

export function DesignPreview({
  conversationId,
  pick,
  body,
  onClose,
}: {
  conversationId: string
  pick: DesignPick
  body: string
  onClose: () => void
}) {
  const { t } = useLingui()
  const [phone, setPhone] = useState(false)
  const [dark, setDark] = useState(false)
  const typed = useDebounced(body.trim(), 800)
  const preview = useDesignPreview(conversationId, pick, typed, dark, true)
  const title = pick.name
  return (
    <PanelDialog
      title={<Trans>Preview of {title}</Trans>}
      description={preview.data?.subject}
      onClose={onClose}
      className="sm:max-w-3xl"
    >
      <div className="max-h-[65svh] overflow-y-auto" aria-busy={preview.isFetching}>
        <ErrorAlert error={preview.error} />
        {preview.isPending && <Skeleton className="h-80 w-full" />}
        {preview.data && (
          <div className="mx-auto" style={{ maxWidth: phone ? 375 : undefined }}>
            <MailFrame html={preview.data.html} dark={dark} title={t`Preview of the design`} />
          </div>
        )}
      </div>
      <DialogFooter>
        <Toggle pressed={phone} onPressedChange={setPhone}>
          <Trans>Phone</Trans>
        </Toggle>
        <Toggle pressed={dark} onPressedChange={setDark}>
          <Trans>Dark</Trans>
        </Toggle>
        <Button onClick={onClose}>
          <Trans>Close</Trans>
        </Button>
      </DialogFooter>
    </PanelDialog>
  )
}
