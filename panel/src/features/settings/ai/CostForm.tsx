import { Trans, useLingui } from "@lingui/react/macro"

import { KeyValues } from "@/components/SettingsBlocks"
import { LinkForm } from "@/features/linking/LinkForm"
import type { ReadingCost } from "@/features/settings/ai/changes"
import { useAi } from "@/features/settings/ai/queries"
import { PROVIDERS, useMoney } from "@/features/settings/ai/text"

export function CostForm({
  filename,
  cost,
  rest,
  busy,
  error,
  onClose,
  onSubmit,
  children,
}: {
  filename: string
  cost: ReadingCost
  rest?: boolean
  busy: boolean
  error?: string
  onClose: () => void
  onSubmit: () => void
  children?: React.ReactNode
}) {
  const { t, i18n } = useLingui()
  const most = useMoney().whole(cost.usd)
  const connection = useAi().data?.connection
  const provider = connection && PROVIDERS[connection.provider].name
  return (
    <LinkForm
      title={<Trans>Read this PDF?</Trans>}
      description={provider && <Trans>The pages of a PDF are sent to {provider}, which writes out their text.</Trans>}
      submit={<Trans>Read it for up to {most}</Trans>}
      ready
      busy={busy}
      error={error}
      onClose={onClose}
      onSubmit={onSubmit}
    >
      <KeyValues
        rows={[
          [
            t`File`,
            <span key="file" dir="auto">
              {filename}
            </span>,
          ],
          [rest ? t`Pages left to read` : t`Pages`, new Intl.NumberFormat(i18n.locale).format(cost.pages)],
          [t`Cost`, t`up to ${most}`],
        ]}
      />
      {children}
    </LinkForm>
  )
}
