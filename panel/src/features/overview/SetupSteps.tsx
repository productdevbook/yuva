import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronRightIcon, CircleCheckIcon, CircleIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { Side } from "@/components/Side"
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item"
import type { Home } from "@/features/overview/data"

type Step = NonNullable<Home["setup"]>["items"][number]

const ADDRESSES: Record<Step["id"], string> = {
  chat: "/setup/start/chat",
  email: "/setup/start/email",
  mail: "/setup/mail",
  app: "/setup/start/app",
  docs: "/setup/start/docs",
  analytics: "/setup/analytics",
  newsletter: "/setup/newsletter",
}

export function SetupSteps({ steps }: { steps: Step[] }) {
  const { t } = useLingui()
  const text: Record<Step["id"], [string, string]> = {
    chat: [t`Website chat`, t`A chat bubble on your site, from one line of HTML`],
    email: [t`E-mail`, t`Mail to your support address, answered from it`],
    mail: [t`Team mail`, t`A shared mailbox like hello@ or billing@ for your team`],
    app: [t`Mobile app`, t`Help and feedback inside your iOS or Android app`],
    docs: [t`Documentation site`, t`“Was this page helpful?”, feedback and discussions on your docs`],
    analytics: [t`Analytics`, t`Visitors of your website or app, without cookies`],
    newsletter: [t`Newsletter`, t`A mailing list with subscribe forms, for your broadcasts`],
  }
  return (
    <Side title={<Trans>Set up Yuva</Trans>}>
      <ItemGroup className="gap-2!">
        {steps.map(({ id, done }) => {
          const content = (
            <>
              <ItemMedia variant="icon">
                {done ? <CircleCheckIcon className="text-good" /> : <CircleIcon className="text-muted-foreground" />}
              </ItemMedia>
              <ItemContent>
                <ItemTitle>{text[id][0]}</ItemTitle>
                <ItemDescription>{done ? <Trans>Done</Trans> : text[id][1]}</ItemDescription>
              </ItemContent>
            </>
          )
          return (
            <div key={id} role="listitem">
              {done ? (
                <Item variant="muted">{content}</Item>
              ) : (
                <Item variant="outline" render={<Link to={ADDRESSES[id]} state={{ back: "/" }} />}>
                  {content}
                  <ChevronRightIcon className="size-4 text-muted-foreground rtl:rotate-180" />
                </Item>
              )}
            </div>
          )
        })}
      </ItemGroup>
    </Side>
  )
}
