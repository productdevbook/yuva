import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, InboxIcon, LayoutGridIcon, MessageCircleIcon, MonitorIcon } from "lucide-react"

import { FieldDescription, FieldLegend, FieldSet } from "@/components/ui/field"
import { IconCards } from "@/features/auth/IconCards"
import { initials } from "@/lib/format"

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

export function HeaderPreview({ name, person }: { name: string; person: string }) {
  const { t } = useLingui()
  const shown = name || t`Your workspace`
  return (
    <>
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <MonitorIcon className="size-4 shrink-0" />
        <Trans>Your team sees this at the top of the panel</Trans>
      </p>
      <div aria-hidden className="flex flex-col gap-2 text-sm">
        <div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2">
          <span className="grid size-5 place-items-center rounded-sm bg-primary text-[11px] font-medium text-primary-foreground">
            {[...shown][0]?.toLocaleUpperCase()}
          </span>
          <span className="truncate font-medium">{shown}</span>
          <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="text-muted-foreground">/</span>
          <span className="truncate text-muted-foreground">
            <Trans>All products</Trans>
          </span>
          <span className="ms-auto grid size-6 shrink-0 place-items-center rounded-full bg-muted text-[10px] text-muted-foreground">
            {initials(person)}
          </span>
        </div>
        <div className="flex gap-4 overflow-hidden rounded-lg border bg-card px-3 py-1.5 text-xs whitespace-nowrap text-muted-foreground">
          <span className="font-medium text-foreground">
            <Trans>Overview</Trans>
          </span>
          <span>
            <Trans>Inbox</Trans>
          </span>
          <span>
            <Trans>People</Trans>
          </span>
          <span>
            <Trans>Campaigns</Trans>
          </span>
        </div>
      </div>
    </>
  )
}
