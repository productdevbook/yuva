import { useState } from "react"

import { BulkFailures, type BulkFailure } from "@/components/BulkFailures"
import { usePublicError } from "@/features/public/errors"
import type { Selection } from "@/hooks/use-selection"
import type { BulkResult } from "@/lib/api"
import { toast } from "@/lib/toast"

export function useBulkRun(name: (id: string) => string | undefined, selection?: Selection) {
  const errorText = usePublicError()
  const [failed, setFailed] = useState<BulkFailure[]>([])
  return {
    done: (r: BulkResult, text: string, undo?: () => unknown) => {
      setFailed(r.failed)
      if (r.succeeded.length > 0) toast(text, undo)
      selection?.stop()
    },
    fail: (err: unknown) => toast(errorText(err) ?? ""),
    dialog: <BulkFailures failed={failed} name={name} onClose={() => setFailed([])} />,
  }
}
