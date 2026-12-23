import { Plural, Trans, useLingui } from "@lingui/react/macro"

import { LinkButton } from "@/components/LinkButton"
import { useGo } from "@/features/public/useGo"
import type { StatusPage } from "@/lib/api"
import { useSession } from "@/lib/session"

export function Reach({ page }: { page: StatusPage }) {
  const { t } = useLingui()
  const { at } = useGo()
  const { canManage } = useSession()
  const sub = page.email_subscribers
  const { subscribed } = sub.counts
  return (
    <section className="y-cd" aria-label={t`E-mail subscribers`}>
      {sub.enabled ? (
        <div className="y-li">
          <span className="y-grow">
            <span className="y-t">
              <Plural
                value={subscribed}
                one="# person subscribes to this page"
                other="# people subscribe to this page"
              />
            </span>
            <br />
            <span className="y-sub">
              <Trans>
                They get an e-mail when an incident opens, is updated and is resolved, unless you turn the notice off.
              </Trans>
            </span>
          </span>
          {sub.list_id && (
            <LinkButton variant="outline" size="sm" to={at(`/broadcasts/lists/${sub.list_id}`)}>
              <Trans>See subscribers</Trans>
            </LinkButton>
          )}
        </div>
      ) : (
        <div className="y-li">
          <span className="y-grow">
            <span className="y-t">
              <Trans>Notices are not sent by e-mail</Trans>
            </span>
            <br />
            <span className="y-sub">
              <Trans>Visitors cannot subscribe until you turn e-mail notices on in the page settings.</Trans>
            </span>
          </span>
          {canManage && (
            <LinkButton variant="outline" size="sm" to={at("/status", { page: page.id, tab: "settings" })}>
              <Trans>Settings</Trans>
            </LinkButton>
          )}
        </div>
      )}
    </section>
  )
}
