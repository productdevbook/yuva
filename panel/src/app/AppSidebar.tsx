import { useLingui } from "@lingui/react/macro"
import { MenuIcon } from "lucide-react"
import { Suspense, useState } from "react"

import { setNavSheet, useNavSheet } from "@/app/navSheetState"
import { Button } from "@/components/ui/button"
import { lazy } from "@/lib/lazy"

const NavSheet = lazy(() => import("@/app/NavSheet").then((m) => ({ default: m.NavSheet })))

export function AppSidebar({ onKeys, className }: { onKeys: () => void; className?: string }) {
  const { t } = useLingui()
  const [shown] = useNavSheet()
  const [used, setUsed] = useState(false)
  if (shown && !used) setUsed(true)
  return (
    <>
      <Button
        variant="outline"
        size="icon"
        aria-label={t`Open the menu`}
        title={t`Open the menu`}
        aria-haspopup="dialog"
        aria-expanded={shown}
        className={className}
        onClick={() => setNavSheet(true)}
      >
        <MenuIcon />
      </Button>
      {used && (
        <Suspense fallback={null}>
          <NavSheet onKeys={onKeys} />
        </Suspense>
      )}
    </>
  )
}
