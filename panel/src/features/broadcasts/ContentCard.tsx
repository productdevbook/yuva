import { Trans, useLingui } from "@lingui/react/macro"
import { PencilIcon } from "lucide-react"
import { Suspense } from "react"
import { Link } from "@hamur/adapter-react"

import { Facts } from "@/components/Facts"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Box } from "@/features/broadcasts/Box"
import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { addressOf } from "@/features/broadcasts/sender"
import { useScoped } from "@/features/broadcasts/useScoped"
import { designLink, useDesign } from "@/features/designs/designQueries"
import { lazy } from "@/lib/lazy"

const MailPreview = lazy(() => import("@/features/broadcasts/MailPreview").then((m) => ({ default: m.MailPreview })))

export function ContentCard({
  inboxId,
  channelId,
  designId,
  subject,
  preheader,
  locale,
  canEditDesign,
  onEdit,
}: {
  inboxId: string
  channelId?: string
  designId?: string
  subject: string
  preheader: string
  locale?: string
  canEditDesign: boolean
  onEdit?: () => void
}) {
  const { t } = useLingui()
  const at = useScoped()
  const channel = useInboxChannels(inboxId).data?.find((c) => c.id === channelId)
  const design = useDesign(designId ?? "").data
  const doc = design?.document
  const name = channel?.email?.display_name || channel?.name || ""
  const address = addressOf(channel)
  const from = address ? (name ? `${name} <${address}>` : address) : name
  return (
    <Box
      title={<Trans>Content</Trans>}
      actions={
        <>
          {designId && canEditDesign && (
            <Link to={at(designLink(designId))} className="text-[13px] text-link hover:underline">
              <Trans>Edit design</Trans>
            </Link>
          )}
          {onEdit && (
            <Button variant="ghost" size="sm" title={t`Edit`} onClick={onEdit}>
              <PencilIcon data-icon="inline-start" />
              <Trans>Edit</Trans>
            </Button>
          )}
        </>
      }
    >
      <div className="p-4">
        <Facts
          rows={[
            [
              t`Subject`,
              subject ? (
                <span key="subject" dir="auto">
                  {subject}
                </span>
              ) : (
                <span key="none" className="text-ink-quiet">{t`No subject yet`}</span>
              ),
            ],
            [
              t`Design`,
              design?.name ?? (designId ? "…" : <span key="none" className="text-ink-quiet">{t`Not chosen`}</span>),
            ],
            [t({ message: "Sender", context: "broadcast content" }), from || "—"],
          ]}
        />
      </div>
      <div className="mx-4 mb-4 overflow-hidden rounded-xl border bg-ground p-4">
        <Suspense fallback={<Skeleton className="h-96 w-full" />}>
          <MailPreview
            picked={!!designId}
            doc={doc}
            inboxId={inboxId}
            locale={locale}
            sender={name}
            subject={subject}
            preheader={preheader || doc?.preheader || ""}
          />
        </Suspense>
      </div>
    </Box>
  )
}
