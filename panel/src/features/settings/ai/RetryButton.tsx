import { Trans } from "@lingui/react/macro"
import { Suspense, useState } from "react"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { readingCost, type ReadingCost } from "@/features/settings/ai/changes"
import { useAiDocumentMutations } from "@/features/settings/ai/queries"
import { useAiError } from "@/features/settings/ai/text"
import type { AiDocument } from "@/lib/api"
import { lazy } from "@/lib/lazy"
import { toast } from "@/lib/toast"

const CostForm = lazy(() => import("@/features/settings/ai/CostForm").then((m) => ({ default: m.CostForm })))

export function RetryButton({ inboxId, document }: { inboxId: string; document: AiDocument }) {
  const errorText = useAiError()
  const { retry } = useAiDocumentMutations(inboxId, document.id)
  const [cost, setCost] = useState<ReadingCost>()
  const read = (confirmed?: number) =>
    retry.mutate(confirmed, {
      onSuccess: () => setCost(undefined),
      onError: (err) => {
        const asked = readingCost(err)
        if (asked) setCost(asked)
        else if (confirmed === undefined) toast(errorText(err) ?? "")
      },
    })
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="max-sm:h-10"
        disabled={retry.isPending}
        onClick={() => read()}
      >
        {retry.isPending && <Spinner data-icon="inline-start" />}
        <Trans>Try again</Trans>
      </Button>
      {cost && (
        <Suspense fallback={null}>
          <CostForm
            rest
            filename={document.filename ?? document.title}
            cost={cost}
            busy={retry.isPending}
            error={readingCost(retry.error) ? undefined : errorText(retry.error)}
            onClose={() => {
              retry.reset()
              setCost(undefined)
            }}
            onSubmit={() => read(cost.usd)}
          />
        </Suspense>
      )}
    </>
  )
}
