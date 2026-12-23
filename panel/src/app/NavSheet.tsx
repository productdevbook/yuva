import { Dialog } from "@base-ui/react/dialog"
import { useLingui } from "@lingui/react/macro"
import { CircleHelpIcon, LayoutGridIcon, MoonIcon, SunIcon } from "lucide-react"
import { useEffect, useRef } from "react"
import { Link, useRoute } from "@hamur/adapter-react"

import { useIsPhone } from "@/app/frame"
import { MemberMenu } from "@/app/MemberMenu"
import { setNavSheet, useNavSheet } from "@/app/navSheetState"
import { SettingsLink, SideLinks } from "@/app/SideMenu"
import { Switcher } from "@/app/Sidebar"
import { setTheme, useDark } from "@/lib/theme"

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
  const { t } = useLingui()
  const [shown, show] = useNavSheet()
  const phone = useIsPhone()
  const dark = useDark()
  useCloseOnNavigate()
  return (
    <Dialog.Root open={shown} onOpenChange={show}>
      <Dialog.Portal>
        <Dialog.Backdrop className={phone ? "y-ov" : "fixed inset-0 z-40 bg-(--ov)"} />
        <Dialog.Popup
          aria-label={t`Main menu`}
          className={
            phone
              ? "y-psheet"
              : "fixed inset-y-0 start-0 z-50 w-72 overflow-y-auto bg-(--kr) p-2 shadow-(--sh) outline-none"
          }
        >
          <nav className="y-col" aria-label={t`Places`}>
            {!phone && <Switcher />}
            <SideLinks />
            <span className="y-gh">{t`Account`}</span>
            <SettingsLink />
            <Link className="y-nl" to="/workspaces">
              <LayoutGridIcon aria-hidden className="y-i" size={16} />
              <span>{t`Workspaces`}</span>
            </Link>
            <button type="button" className="y-nl" onClick={() => setTheme(dark ? "light" : "dark")}>
              {dark ? (
                <SunIcon aria-hidden className="y-i" size={16} />
              ) : (
                <MoonIcon aria-hidden className="y-i" size={16} />
              )}
              <span>{dark ? t`Light appearance` : t`Dark appearance`}</span>
            </button>
            {!phone && (
              <button
                type="button"
                className="y-nl"
                onClick={() => {
                  show(false)
                  onKeys()
                }}
              >
                <CircleHelpIcon aria-hidden className="y-i" size={16} />
                <span>{t`Help and shortcuts`}</span>
              </button>
            )}
            <MemberMenu />
          </nav>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
