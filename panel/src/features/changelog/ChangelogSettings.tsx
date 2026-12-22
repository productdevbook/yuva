import { Trans, useLingui } from "@lingui/react/macro"

import { useDeleteChangelog, useUpdateChangelog } from "@/features/changelog/queries"
import { useSubscribeList } from "@/features/changelog/useSubscribeList"
import { DeletePart } from "@/features/public/DeletePart"
import { OwnDomain } from "@/features/public/OwnDomain"
import { PublicAddress } from "@/features/public/PublicAddress"
import { SettingsForm, useCommonFields } from "@/features/public/SettingsForm"
import { SettingsFrame } from "@/features/public/SettingsFrame"
import { usePropertyOptions } from "@/features/public/usePropertyOptions"
import type { Changelog } from "@/lib/api"
import { toast } from "@/lib/toast"

export function ChangelogSettings({ changelog, onBack }: { changelog: Changelog; onBack: () => void }) {
  const { t } = useLingui()
  const common = useCommonFields()
  const save = useUpdateChangelog(changelog.id)
  const domain = useUpdateChangelog(changelog.id)
  const remove = useDeleteChangelog(changelog.id)
  const properties = usePropertyOptions()
  const subscribeList = useSubscribeList(changelog, save.error)
  return (
    <SettingsFrame title={t`Updates settings`} from={t`Updates`} onBack={onBack}>
      <SettingsForm
        page={changelog}
        save={save}
        fields={[
          common.name,
          common.description,
          common.slug,
          common.locales,
          common.main,
          ...properties,
          subscribeList,
          common.agents,
        ]}
      />
      <PublicAddress url={changelog.url} published={changelog.published} />
      <OwnDomain page={changelog} example="updates.example.com" save={domain} />
      <DeletePart
        name={changelog.name}
        text={<Trans>Deletes its posts and translations. The public address, the feed and the widget part stop.</Trans>}
        label={<Trans>Delete changelog</Trans>}
        error={remove.error}
        busy={remove.isPending}
        onDelete={() =>
          remove.mutate(undefined, {
            onSuccess: () => {
              toast(t`Changelog deleted`)
              onBack()
            },
          })
        }
      />
    </SettingsFrame>
  )
}
