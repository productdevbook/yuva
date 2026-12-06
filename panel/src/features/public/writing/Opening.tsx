import { BackButton } from "@/components/BackButton"
import { ListError } from "@/components/ListError"
import { Page } from "@/components/Page"
import { Skeleton } from "@/components/ui/skeleton"

export function Opening({
  title,
  onBack,
  error,
  onRetry,
}: {
  title: string
  onBack: () => void
  error: unknown
  onRetry: () => void
}) {
  return (
    <Page title={title} back={<BackButton onClick={onBack}>{title}</BackButton>}>
      {error ? <ListError error={error} onRetry={onRetry} /> : <Skeleton className="h-96 w-full" />}
    </Page>
  )
}
