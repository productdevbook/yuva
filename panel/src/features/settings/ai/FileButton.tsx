import { Suspense, useState } from "react"

import { Button } from "@/components/ui/button"
import type { AiDocument } from "@/lib/api"
import { lazy } from "@/lib/lazy"

const FileDialog = lazy(() => import("@/features/settings/ai/FileDialog").then((m) => ({ default: m.FileDialog })))

export function FileButton({
  inboxId,
  replaces,
  children,
}: {
  inboxId: string
  replaces?: AiDocument
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" variant="outline" size="sm" className="max-sm:h-10" onClick={() => setOpen(true)}>
        {children}
      </Button>
      {open && (
        <Suspense fallback={null}>
          <FileDialog inboxId={inboxId} replaces={replaces} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  )
}
