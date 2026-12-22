import { useLingui } from "@lingui/react/macro"
import { CircleHelpIcon } from "lucide-react"
import { useEffect, useRef } from "react"
import { useRoute } from "@hamur/adapter-react"

import { useIsPhone } from "@/app/frame"
import { MemberMenu } from "@/app/MemberMenu"
import { setNavSheet, useNavSheet } from "@/app/navSheetState"
import { ProductMenu } from "@/app/ProductMenu"
import { SettingsLink, SideLinks, SlimContext, useNavLink } from "@/app/SideMenu"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"

function useCloseOnNavigate() {
  const { key } = useRoute()
  const seen = useRef(key)
  useEffect(() => {
    if (seen.current === key) return
    seen.current = key
    setNavSheet(false)
  }, [key])
}

export function NavSheet({ onKeys }: { onKeys: () => void }) {
  return (
    <SlimContext value={false}>
      <Sheeted onKeys={onKeys} />
    </SlimContext>
  )
}

function Sheeted({ onKeys }: { onKeys: () => void }) {
  const { t } = useLingui()
  const [shown, show] = useNavSheet()
  const phone = useIsPhone()
  const navLink = useNavLink()
  useCloseOnNavigate()
  return (
    <Sheet open={shown} onOpenChange={show}>
      <SheetContent
        side={phone ? "bottom" : "left"}
        className="max-h-[85svh] gap-0 overflow-y-auto rounded-t-xl bg-card p-2 pb-6 data-[side=left]:w-72 data-[side=left]:rounded-none data-[side=left]:sm:max-w-72"
      >
        <SheetTitle className="sr-only">{t`Main menu`}</SheetTitle>
        <nav aria-label={t`Places`} className="flex flex-col">
          <div className="px-0.5 pb-1">
            <ProductMenu wide />
          </div>
          <SideLinks />
        </nav>
        <div className="mt-2 flex flex-col gap-0.5 border-t pt-2">
          <SettingsLink />
          <button
            type="button"
            className={navLink}
            onClick={() => {
              show(false)
              onKeys()
            }}
          >
            <CircleHelpIcon aria-hidden />
            <span className="truncate">{t`Help and shortcuts`}</span>
          </button>
          <MemberMenu onKeys={onKeys} row />
        </div>
      </SheetContent>
    </Sheet>
  )
}
