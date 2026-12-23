import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { MailIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import { Box, BoxRow, BoxRows } from "@/features/public/Box"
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
      label={t`E-mail subscribers`}
      foot={
        sub.enabled && (
          <>
            {n.format(pending)} {t`have not confirmed`} · {n.format(unsubscribed)} {t`unsubscribed`}.{" "}
            <Trans>
              Subscribers confirm their address by mail first. Everyone gets only the components they chose.
            </Trans>
          </>
        )
      }
    >
      <BoxRows>
        {sub.enabled ? (
          <BoxRow
            icon={<MailIcon />}
            title={
              <Plural
                value={subscribed}
                one="# person subscribes to this page"
                other="# people subscribe to this page"
              />
            }
            text={
              <Trans>
                They get an e-mail when an incident opens, is updated and is resolved, unless you turn the notice off.
              </Trans>
            }
            action={
              sub.list_id && (
                <LinkButton variant="outline" size="sm" to={at(`/broadcasts/lists/${sub.list_id}`)}>
                  <Trans>See subscribers</Trans>
                </LinkButton>
              )
            }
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
      </BoxRows>
    </Box>
  )
}
