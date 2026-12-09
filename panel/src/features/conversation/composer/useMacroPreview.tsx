import { Suspense, useState } from "react"

import type { Macro, MacroPreview as Preview } from "@/lib/api"
import { lazy } from "@/lib/lazy"

const MacroPreview = lazy(() =>
  import("@/features/conversation/composer/MacroPreview").then((m) => ({ default: m.MacroPreview }))
)

export function useMacroPreview(conversationId: string, onApply: (macro: Macro, preview: Preview) => void) {
  const [macro, setMacro] = useState<Macro | null>(null)
  const dialog = macro && (
    <Suspense fallback={null}>
      <MacroPreview
        macro={macro}
        conversationId={conversationId}
        onClose={() => setMacro(null)}
        onApply={(preview) => {
          setMacro(null)
          onApply(macro, preview)
        }}
      />
    </Suspense>
  )
  return [setMacro, dialog] as const
}
