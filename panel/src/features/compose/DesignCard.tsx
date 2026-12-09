import { Trans, useLingui } from "@lingui/react/macro"

import { MailFrame } from "@/components/mail/MailFrame"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useDesignPreview, type DesignPick } from "@/features/conversation/design"
import { useDebounced } from "@/hooks/use-debounced"

export function DesignCard({
  pick,
  conversationId,
  body,
  onRemove,
}: {
  pick: DesignPick
  conversationId?: string
  body: string
  onRemove: () => void
}) {
  const { t } = useLingui()
  const typed = useDebounced(body.trim(), 800)
  const preview = useDesignPreview(conversationId, pick, typed, false, true)
  return (
    <div className="flex flex-col gap-2.5">
      <p className="font-medium">{pick.name}</p>
      <div
        className="h-40 overflow-hidden rounded-lg border bg-background"
        aria-busy={!!conversationId && preview.isFetching}
      >
        {preview.data ? (
          <div aria-hidden className="pointer-events-none w-[222%] origin-top-left scale-[0.45]">
            <MailFrame html={preview.data.html} title={t`Preview of the design`} />
          </div>
        ) : conversationId ? (
          <Skeleton className="size-full" />
        ) : (
          <p className="p-3 text-xs text-muted-foreground">
            <Trans>The preview shows once the draft is saved.</Trans>
          </p>
        )}
      </div>
      <p className="text-muted-foreground">
        <Trans>
          The design goes in the recipient’s language. Merge fields show one person’s details, so it takes one recipient
          and no Cc.
        </Trans>
      </p>
      <Button variant="outline" size="sm" className="self-start" onClick={onRemove}>
        <Trans>Send without the design</Trans>
      </Button>
    </div>
  )
}
