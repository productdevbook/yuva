import { Trans, useLingui } from "@lingui/react/macro"

import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { useDeleteHelpCenter, useUpdateHelpCenter } from "@/features/help/centerQueries"
import { DeletePart } from "@/features/public/DeletePart"
import { OwnDomain } from "@/features/public/OwnDomain"
import { PublicAddress } from "@/features/public/PublicAddress"
import { SettingsForm, useCommonFields } from "@/features/public/SettingsForm"
import { SettingsFrame } from "@/features/public/SettingsFrame"
import { usePropertyOptions } from "@/features/public/usePropertyOptions"
import type { HelpCenter } from "@/lib/api"
import { toast } from "@/lib/toast"

export function HelpSettings({ center, onBack }: { center: HelpCenter; onBack: () => void }) {
  const { t } = useLingui()
  const common = useCommonFields()
  const save = useUpdateHelpCenter(center.id)
  const domain = useUpdateHelpCenter(center.id)
  const remove = useDeleteHelpCenter(center.id)
  const chats = (useInboxChannels(center.inbox_id).data ?? []).filter((c) => c.kind === "chat")
  const properties = usePropertyOptions()
  return (
    <SettingsFrame title={t`Help center settings`} from={t`Help center`} onBack={onBack}>
      <SettingsForm
        page={center}
        save={save}
        fields={[
          common.name,
          common.description,
          common.slug,
          common.locales,
          common.main,
          { key: "logo_url", kind: "link", label: <Trans>Logo URL</Trans>, hint: <Trans>An https image.</Trans> },
          { key: "accent_color", kind: "color", label: <Trans>Accent colour</Trans> },
          { key: "site_url", kind: "link", label: <Trans>Site link</Trans>, hint: <Trans>Your product.</Trans> },
          {
            key: "chat_channel_id",
            kind: "select",
            label: <Trans>Chat channel</Trans>,
            hint: <Trans>The pages offer this chat under “Still need help?”.</Trans>,
            options: chats.map((c) => [c.id, c.name]),
          },
          ...properties,
          {
            key: "article_comments",
            kind: "switch",
            label: <Trans>Ask what was missing after No</Trans>,
            hint: <Trans>Readers who answer No can write a comment. It arrives as feedback in the inbox.</Trans>,
          },
          common.agents,
        ]}
      />
      <PublicAddress url={center.url} published={center.published} />
      <OwnDomain page={center} example="help.example.com" save={domain} />
      <DeletePart
        name={center.name}
        text={
          <Trans>Deletes its collections, articles, revisions and counters. The public address stops working.</Trans>
        }
        label={<Trans>Delete help center</Trans>}
        error={remove.error}
        busy={remove.isPending}
        onDelete={() =>
          remove.mutate(undefined, {
            onSuccess: () => {
              toast(t`Help center deleted`)
              onBack()
            },
          })
        }
      />
    </SettingsFrame>
  )
}
