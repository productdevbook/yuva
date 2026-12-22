import { Trans } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { DownloadIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { downloadReport, useReportZone, type ReportQuery } from "@/features/reports/data"
import { useErrorText } from "@/lib/errors"
import { toast } from "@/lib/toast"

export function Download({
  query,
  disabled,
  download = downloadReport,
}: {
  query: ReportQuery
  disabled?: boolean
  download?: typeof downloadReport
}) {
  const errorText = useErrorText()
  const zone = useReportZone()
  const save = useMutation({ mutationFn: () => download(query, zone), onError: (e) => toast(errorText(e)) })
  return (
    <Button
      variant="outline"
      size="sm"
      className="ms-auto bg-background"
      disabled={disabled || save.isPending}
      onClick={() => save.mutate()}
    >
      <DownloadIcon data-icon="inline-start" />
      <Trans>Download CSV</Trans>
    </Button>
  )
}
