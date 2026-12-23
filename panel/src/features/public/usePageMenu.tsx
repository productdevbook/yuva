import { Trans, useLingui } from "@lingui/react/macro"
import { EyeOffIcon, GlobeIcon } from "lucide-react"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { scoped } from "@/app/places"
import { Side } from "@/components/Side"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { usePublicError } from "@/features/public/errors"
import { useConfirm } from "@/lib/confirm"
import { useProduct } from "@/lib/products"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

export function usePageMenu({
  title,
  page,
  save,
  preview,
  extra,
}: {
  title: string
  page: { name: string; url: string; published: boolean }
  save: {
    mutate: (body: { published: boolean }, options: { onSuccess: () => void }) => void
    isPending: boolean
    error: unknown
  }
  preview?: (onClose: () => void) => React.ReactNode
  extra: PageAction[]
}) {
  const { t } = useLingui()
  const errorText = usePublicError()
  const { canManage } = useSession()
  const { navigate } = useRouter()
  const product = useProduct().id
  const [previewing, setPreviewing] = useState(false)
  const [confirm, dialog] = useConfirm()
  const { name, published, url } = page
  const publish = () => save.mutate({ published: true }, { onSuccess: () => toast(t`Published`) })
  const unpublish = () =>
    confirm({
      title: <Trans>Unpublish {name}?</Trans>,
      description: (
        <Trans>The public address answers “not found” until you publish it again. Nothing is deleted.</Trans>
      ),
      confirm: <Trans>Unpublish</Trans>,
      run: () => save.mutate({ published: false }, { onSuccess: () => toast(t`Unpublished`) }),
    })
  const look: PageAction[] = [
    ...(published
      ? [
          {
            id: "public-view",
            label: t`View the public page`,
            keys: "w",
            run: () => void window.open(url, "_blank", "noopener,noreferrer"),
          },
        ]
      : []),
    ...(preview ? [{ id: "public-preview", label: t`Preview`, keys: "v", run: () => setPreviewing(true) }] : []),
    { id: "public-summary", label: t`Public pages`, run: () => void navigate(scoped("/public", product)) },
  ]
  const state: PageAction[] = canManage
    ? [
        published
          ? { id: "public-unpublish", label: t`Unpublish the page`, keys: "P", run: unpublish, destructive: true }
          : { id: "public-publish", label: t`Publish the page`, keys: "P", run: publish },
      ]
    : []
  usePageActions({ title, actions: [...look, ...extra, ...state] })
  return {
    menu: <ActionMenu keys groups={[look, extra, state]} />,
    box: (
      <Side title={<Trans>Public page</Trans>}>
        <p className="flex items-start gap-2">
          {published ? (
            <GlobeIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-good" />
          ) : (
            <EyeOffIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          )}
          {published ? (
            <Trans>Published</Trans>
          ) : (
            <Trans>The public page is not published. Only your team sees what is here.</Trans>
          )}
        </p>
        {published ? (
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            dir="ltr"
            className="wrap-anywhere underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            {url.replace(/^https?:\/\//, "")}
          </a>
        ) : (
          <span dir="ltr" className="wrap-anywhere text-muted-foreground">
            {url.replace(/^https?:\/\//, "")}
          </span>
        )}
        {!published && canManage && (
          <Button variant="outline" size="sm" className="self-start" disabled={save.isPending} onClick={publish}>
            <Trans>Publish the page</Trans>
          </Button>
        )}
      </Side>
    ),
    badge: !published && (
      <Badge variant="outline">
        <EyeOffIcon />
        <Trans>Not published yet</Trans>
      </Badge>
    ),
    rest: (
      <>
        <ErrorAlert error={errorText(save.error)} />
        {dialog}
        {previewing && preview?.(() => setPreviewing(false))}
      </>
    ),
  }
}
