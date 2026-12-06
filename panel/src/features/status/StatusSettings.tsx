import { Trans, useLingui } from "@lingui/react/macro"

import { DeletePart } from "@/features/public/DeletePart"
import { OwnDomain } from "@/features/public/OwnDomain"
import { PublicAddress } from "@/features/public/PublicAddress"
import { SettingsForm, useCommonFields } from "@/features/public/SettingsForm"
import { SettingsFrame } from "@/features/public/SettingsFrame"
import { EmailSubscribers } from "@/features/status/EmailSubscribers"
import { useDeleteStatusPage, usePatchStatusPage } from "@/features/status/queries"
import type { StatusPage } from "@/lib/api"
import { toast } from "@/lib/toast"
import { timeZones } from "@/lib/utils"

export function StatusSettings({ page, onBack }: { page: StatusPage; onBack: () => void }) {
  const { t } = useLingui()
  const common = useCommonFields()
  const save = usePatchStatusPage(page.id)
  const domain = usePatchStatusPage(page.id)
  const remove = useDeleteStatusPage(page.id)
  return (
    <SettingsFrame title={t`Status page settings`} from={t`Status`} onBack={onBack}>
      <SettingsForm
        page={page}
        save={save}
        fields={[
          common.name,
          common.description,
          common.slug,
          { key: "logo_url", kind: "link", label: <Trans>Logo URL</Trans>, hint: <Trans>An https image.</Trans> },
          {
            key: "logo_dark_url",
            kind: "link",
            label: <Trans>Dark mode logo URL</Trans>,
            hint: <Trans>Shown instead of the logo in dark mode.</Trans>,
          },
          {
            key: "show_name",
            kind: "switch",
            label: <Trans>Show the name next to the logo</Trans>,
            hint: <Trans>Turn off when the logo already contains the name.</Trans>,
          },
          { key: "accent_color", kind: "color", label: <Trans>Accent colour</Trans> },
          { key: "site_url", kind: "link", label: <Trans>Site link</Trans>, hint: <Trans>Your product.</Trans> },
          {
            key: "support_url",
            kind: "support",
            label: <Trans>Support link</Trans>,
            hint: <Trans>A page or a mailto: link where customers get help.</Trans>,
          },
          {
            key: "locale",
            kind: "language",
            label: <Trans>Language</Trans>,
            hint: <Trans>The language of the page’s words.</Trans>,
          },
          {
            key: "timezone",
            kind: "select",
            required: true,
            label: <Trans>Time zone</Trans>,
            hint: <Trans>The zone of the day bars.</Trans>,
            options: [...new Set([page.timezone, ...timeZones()])].map((z) => [z, z]),
          },
          { key: "history_days", kind: "number", min: 7, max: 90, label: <Trans>Days of history</Trans> },
          {
            key: "show_uptime",
            kind: "switch",
            label: <Trans>Show uptime</Trans>,
            hint: <Trans>A percentage next to each component.</Trans>,
          },
          {
            key: "show_response_times",
            kind: "switch",
            label: <Trans>Show response times</Trans>,
            hint: <Trans>The last 24 hours of components with an http or tcp monitor.</Trans>,
          },
          {
            key: "show_follow",
            kind: "switch",
            label: <Trans>Show feed, badge and embed</Trans>,
            hint: <Trans>The Follow and embed section and the feed and badge links.</Trans>,
          },
        ]}
      />
      <EmailSubscribers page={page} />
      <PublicAddress url={page.url} published={page.published} />
      <OwnDomain page={page} example="status.example.com" save={domain} />
      <DeletePart
        name={page.name}
        text={
          <Trans>Deletes its components, incidents, monitors and day history. The public address stops working.</Trans>
        }
        label={<Trans>Delete status page</Trans>}
        error={remove.error}
        busy={remove.isPending}
        onDelete={() =>
          remove.mutate(undefined, {
            onSuccess: () => {
              toast(t`Status page deleted`)
              onBack()
            },
          })
        }
      />
    </SettingsFrame>
  )
}
