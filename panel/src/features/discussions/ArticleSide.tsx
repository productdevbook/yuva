import { Trans, useLingui } from "@lingui/react/macro"
import { FileTextIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Side } from "@/components/Side"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useHelpCenter } from "@/features/help/queries"
import { useTurnIntoArticle } from "@/features/discussions/queries"
import { useGo } from "@/features/public/useGo"
import { useAltKey } from "@/hooks/use-alt-key"
import type { Discussion } from "@/lib/api"
import { usePageActions } from "@/lib/pageActions"
import { alt } from "@/lib/shortcuts"

export function ArticleSide({ d }: { d: Discussion }) {
  const { t } = useLingui()
  const { go } = useGo()
  const center = useHelpCenter(d.inbox_id ?? "")
  const make = useTurnIntoArticle(d.id)
  const run = () => {
    if (!center || make.isPending) return
    make.mutate(center.id, {
      onSuccess: (a) => go(`/knowledge/${center.id}/articles/${a.id}`, { locale: center.default_locale }),
    })
  }
  useAltKey("KeyA", run)
  usePageActions(
    {
      title: t`Article`,
      actions: center ? [{ id: "thread-article", label: t`Turn into an article`, keys: `${alt} a`, run }] : [],
    },
    false
  )
  if (!center) return null
  return (
    <Side title={<Trans>Turn into</Trans>}>
      <Button variant="outline" className="justify-start" disabled={make.isPending} title={`${alt} A`} onClick={run}>
        {make.isPending ? <Spinner data-icon="inline-start" /> : <FileTextIcon data-icon="inline-start" />}
        <Trans>Turn into an article</Trans>
      </Button>
      <p className="text-xs text-muted-foreground">
        <Trans>The published text becomes a draft in your help center. Nothing is shown to readers.</Trans>
      </p>
      <ErrorAlert error={make.error} />
    </Side>
  )
}
