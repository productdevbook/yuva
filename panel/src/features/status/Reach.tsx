import { Trans, useLingui } from "@lingui/react/macro"
import { MailIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import { Box, BoxRow } from "@/features/public/Box"
import { Tiles } from "@/features/public/Tiles"
import { useGo } from "@/features/public/useGo"
import type { StatusPage } from "@/lib/api"
import { useSession } from "@/lib/session"

export function Reach({ page }: { page: StatusPage }) {
  const { t, i18n } = useLingui()
  const { at } = useGo()
  const { canManage } = useSession()
  const sub = page.email_subscribers
  const n = new Intl.NumberFormat(i18n.locale)
  const { subscribed, pending, unsubscribed } = sub.counts
  return (
    <Box
      title={t`E-mail subscribers`}
      label={t`E-mail subscribers`}
      side={
        sub.list_id && (
          <LinkButton variant="outline" size="sm" to={at(`/broadcasts/lists/${sub.list_id}`)}>
            <Trans>See subscribers</Trans>
          </LinkButton>
        )
      }
      foot={
        <Trans>Subscribers confirm their address by mail first. Everyone gets only the components they chose.</Trans>
      }
    >
      {sub.enabled ? (
        <Tiles
          tiles={[
            { key: "subscribed", value: n.format(subscribed), label: t`subscribed` },
            { key: "pending", value: n.format(pending), label: t`have not confirmed` },
            { key: "unsubscribed", value: n.format(unsubscribed), label: t`unsubscribed` },
          ]}
        />
      ) : (
        <BoxRow
          icon={<MailIcon />}
          title={t`Notices are not sent by e-mail`}
          text={<Trans>Visitors cannot subscribe until you turn e-mail notices on in the page settings.</Trans>}
          action={
            canManage && (
              <LinkButton variant="outline" size="sm" to={at("/status", { page: page.id, tab: "settings" })}>
                <Trans>Settings</Trans>
              </LinkButton>
            )
          }
        />
      )}
    </Box>
  )
}
