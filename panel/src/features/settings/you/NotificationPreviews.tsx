import { Trans, useLingui } from "@lingui/react/macro"
import { MailIcon, SmartphoneIcon } from "lucide-react"
import { useState } from "react"

import { CardPreview, PreviewBox } from "@/components/SettingsCard"
import { useInboxes } from "@/lib/workspace"

function useSample() {
  const { t } = useLingui()
  const inboxes = useInboxes().data ?? []
  return {
    product: inboxes[0]?.name ?? t`Support`,
    contact: t`Ahmet Yılmaz`,
    message: t`My ticket e-mail did not arrive; when will it?`,
  }
}

export function LockScreenPreview() {
  const { i18n } = useLingui()
  const { product, contact, message } = useSample()
  const [now] = useState(() => new Date())
  return (
    <CardPreview icon={<SmartphoneIcon />} label={<Trans>On your phone’s lock screen</Trans>}>
      <div className="flex max-w-[400px] flex-col items-center gap-3 rounded-2xl bg-slate-800 px-3 pt-5 pb-3 text-white">
        <div className="text-center">
          <p className="text-3xl font-light tabular-nums">
            {new Intl.DateTimeFormat(i18n.locale, { hour: "2-digit", minute: "2-digit" }).format(now)}
          </p>
          <p className="text-xs text-white/70">
            {new Intl.DateTimeFormat(i18n.locale, { weekday: "long", day: "numeric", month: "long" }).format(now)}
          </p>
        </div>
        <div className="flex w-full flex-col rounded-xl bg-white/90 px-3 py-2 text-[13px] text-slate-900">
          <p className="flex justify-between gap-2">
            <b className="truncate">
              {product} · {contact}
            </b>
            <span className="text-xs text-slate-500">
              <Trans>now</Trans>
            </span>
          </p>
          <p className="truncate">{message}</p>
        </div>
      </div>
    </CardPreview>
  )
}

export function MailPreview() {
  const { i18n } = useLingui()
  const { product, contact, message } = useSample()
  const [now] = useState(() => new Date())
  const time = new Intl.DateTimeFormat(i18n.locale, { hour: "2-digit", minute: "2-digit" }).format(now)
  return (
    <CardPreview icon={<MailIcon />} label={<Trans>How the e-mail arrives</Trans>}>
      <PreviewBox>
        <div className="flex flex-col gap-0.5 text-[13px]">
          <p className="flex justify-between gap-2">
            <span className="min-w-0 truncate">
              <b>Yuva</b>{" "}
              <b>
                {product}: <Trans>{contact} is waiting for a reply</Trans>
              </b>
            </span>
            <span className="shrink-0 text-xs text-muted-foreground">{time}</span>
          </p>
          <p className="truncate text-muted-foreground">
            <Trans>
              {contact} wrote: “{message}”
            </Trans>
          </p>
        </div>
      </PreviewBox>
    </CardPreview>
  )
}
