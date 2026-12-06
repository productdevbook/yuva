import { Trans } from "@lingui/react/macro"

import { Button } from "@/components/ui/button"

export function MoreButton({
  query,
}: {
  query: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown }
}) {
  if (!query.hasNextPage) return null
  return (
    <Button
      variant="ghost"
      className="mx-auto"
      onClick={() => void query.fetchNextPage()}
      disabled={query.isFetchingNextPage}
    >
      <Trans>Show more</Trans>
    </Button>
  )
}
