import { Trans, useLingui } from "@lingui/react/macro"
import { InboxIcon, LayoutGridIcon, MessageCircleIcon } from "lucide-react"

import { FieldDescription, FieldLegend, FieldSet } from "@/components/ui/field"
import { IconCards } from "@/features/auth/IconCards"

export type Focus = "support" | "mail" | "both"

export function FocusField({ value, onChange }: { value: Focus; onChange: (value: Focus) => void }) {
  const { t } = useLingui()
  return (
    <FieldSet className="gap-2">
      <FieldLegend variant="label">
        <Trans>What will you use Yuva for?</Trans>
      </FieldLegend>
      <IconCards<Focus>
        id="focus"
        label={t`What will you use Yuva for?`}
        value={value}
        onChange={onChange}
        options={[
          {
            value: "support",
            icon: <MessageCircleIcon />,
            title: <Trans>Support</Trans>,
            hint: <Trans>Chat, e-mail and in-app support for customers</Trans>,
          },
          {
            value: "mail",
            icon: <InboxIcon />,
            title: <Trans>Team mail</Trans>,
            hint: <Trans>Shared mailboxes for your team</Trans>,
          },
          {
            value: "both",
            icon: <LayoutGridIcon />,
            title: <Trans>Both</Trans>,
            hint: <Trans>Support for customers and shared mailboxes for your team</Trans>,
          },
        ]}
      />
      <FieldDescription>
        <Trans>The setup steps and the sidebar follow it. You can change it later in Settings › General.</Trans>
      </FieldDescription>
    </FieldSet>
  )
}
