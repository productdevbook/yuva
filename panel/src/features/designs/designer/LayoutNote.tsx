import { Trans } from "@lingui/react/macro"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { useDesigner } from "@/features/designs/designer/context"
import { useLanguageName } from "@/lib/format"

export function LayoutNote() {
  const d = useDesigner()
  const name = useLanguageName()
  if (!d.locale) return null
  const language = name(d.original.locale ?? "")
  return (
    <Alert>
      <AlertDescription className="flex flex-col items-start gap-2">
        <Trans>Layout is shared by all languages. Switch to {language} to change it.</Trans>
        <Button variant="outline" size="xs" onClick={() => d.setLocale(null)}>
          {language}
        </Button>
      </AlertDescription>
    </Alert>
  )
}
