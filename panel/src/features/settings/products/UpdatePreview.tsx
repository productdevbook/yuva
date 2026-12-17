import { Trans } from "@lingui/react/macro"
import { DownloadIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"

function Screen({ caption, children }: { caption: React.ReactNode; children: React.ReactNode }) {
  return (
    <figure className="flex min-w-0 flex-col gap-1.5">
      <figcaption className="text-[13px] font-medium">{caption}</figcaption>
      <div inert className="flex min-h-64 flex-1 flex-col justify-center rounded-lg border bg-background p-4">
        {children}
      </div>
    </figure>
  )
}

export function UpdatePreview({ prompt, message }: { prompt: boolean; message?: string }) {
  const custom = message && (
    <span dir="auto" className="block wrap-anywhere whitespace-pre-line">
      {message}
    </span>
  )
  const update = <Trans context="button that opens the app store">Update</Trans>
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {prompt && (
        <Screen caption={<Trans>When a newer version is out</Trans>}>
          <Card>
            <CardHeader>
              <CardTitle>
                <Trans>Update available</Trans>
              </CardTitle>
              <CardDescription>
                {custom || <Trans>A new version of the app is available with the latest improvements and fixes.</Trans>}
              </CardDescription>
            </CardHeader>
            <CardFooter className="flex-wrap justify-end gap-2">
              <Button type="button" variant="outline">
                <Trans context="button that closes the update message">Later</Trans>
              </Button>
              <Button type="button">{update}</Button>
            </CardFooter>
          </Card>
        </Screen>
      )}
      <Screen caption={<Trans>Below the minimum version</Trans>}>
        <Empty className="p-0">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <DownloadIcon />
            </EmptyMedia>
            <EmptyTitle>
              <Trans>Update required</Trans>
            </EmptyTitle>
            <EmptyDescription>
              {custom || <Trans>This version of the app is no longer supported. Update it to continue.</Trans>}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button type="button">{update}</Button>
          </EmptyContent>
        </Empty>
      </Screen>
    </div>
  )
}
