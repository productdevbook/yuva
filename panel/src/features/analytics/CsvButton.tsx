import { useLingui } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { DownloadIcon } from "lucide-react"

import { IconButton } from "@/components/IconButton"
import { useShare } from "@/features/analytics/queries"
import { useErrorText } from "@/lib/errors"
import { toast } from "@/lib/toast"

export function CsvButton({ run }: { run: () => Promise<void> }) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const share = useShare()
  const save = useMutation({ mutationFn: run, onError: (e) => toast(errorText(e)) })
  if (share) return null
  return (
    <IconButton label={t`Download CSV`} disabled={save.isPending} onClick={() => save.mutate()}>
      <DownloadIcon />
    </IconButton>
  )
}
