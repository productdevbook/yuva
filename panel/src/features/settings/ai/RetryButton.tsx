import { Trans } from "@lingui/react/macro"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useAiDocumentMutations } from "@/features/settings/ai/queries"
import { useAiError } from "@/features/settings/ai/text"
import { toast } from "@/lib/toast"

export function RetryButton({ inboxId, documentId }: { inboxId: string; documentId: string }) {
  const errorText = useAiError()
  const { retry } = useAiDocumentMutations(inboxId, documentId)
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="max-sm:h-10"
      disabled={retry.isPending}
      onClick={() => retry.mutate(undefined, { onError: (err) => toast(errorText(err) ?? "") })}
    >
      {retry.isPending && <Spinner data-icon="inline-start" />}
      <Trans>Try again</Trans>
    </Button>
  )
}
