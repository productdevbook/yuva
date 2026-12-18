import { useLingui } from "@lingui/react/macro"
import { MailIcon, ShieldCheckIcon } from "lucide-react"
import { useRoute } from "@hamur/adapter-react"

import { usePlacePage } from "@/app/PlaceTabs"
import { scoped } from "@/app/places"
import { SideNav } from "@/components/SideNav"
import { useSenderRows } from "@/features/broadcasts/sending/senders"
import { useProduct } from "@/lib/products"

export const DELIVERABILITY = "/broadcasts/deliverability"
export const SENDERS = "/broadcasts/senders"

export function CampaignNav() {
  const { t } = useLingui()
  const { path: pathname } = useRoute()
  const { place, page } = usePlacePage()
  const product = useProduct().id
  const rows = useSenderRows()
  const missing = rows?.filter((r) => r.status !== "ready").length
  if (!place) return null
  const sending = [
    { key: DELIVERABILITY, to: DELIVERABILITY, label: t`Deliverability`, icon: <ShieldCheckIcon /> },
    { key: SENDERS, to: SENDERS, label: t`Senders`, icon: <MailIcon />, count: missing },
  ]
  const current = sending.find((s) => pathname.startsWith(s.to))?.key ?? page?.to ?? null
  return (
    <SideNav
      label={t`${place.label} pages`}
      current={current}
      groups={[
        {
          items: place.pages.map((p) => ({
            key: p.to,
            to: scoped(p.to, product),
            label: p.label,
            icon: p.icon && <p.icon />,
          })),
        },
        { label: t`Sending`, items: sending.map((s) => ({ ...s, to: scoped(s.to, product) })) },
      ]}
    />
  )
}
