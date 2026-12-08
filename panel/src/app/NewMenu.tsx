import { useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { lazy, Suspense, useState } from "react"
import { useNavigate } from "react-router"

import type { NewThing } from "@/app/NewItems"
import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { useInboxLink } from "@/features/inbox/address"
import { useSession } from "@/lib/session"

const NewItems = lazy(() => import("@/app/NewItems").then((m) => ({ default: m.NewItems })))
const AddContactDialog = lazy(() =>
  import("@/features/contact/AddContactDialog").then((m) => ({ default: m.AddContactDialog }))
)
const NewBroadcastDialog = lazy(() =>
  import("@/features/broadcasts/NewBroadcastDialog").then((m) => ({ default: m.NewBroadcastDialog }))
)

export function NewMenu({ compact }: { compact?: boolean }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const inboxLink = useInboxLink()
  const { canManage, membership } = useSession()
  const [dialog, setDialog] = useState<"person" | "broadcast" | null>(null)
  const broadcasts = canManage && membership.workspace.broadcasts?.mode !== "off"
  const pick = (what: NewThing) => {
    if (what === "mail") void navigate(inboxLink({ new: "1" }))
    else if (what === "article") void navigate("/knowledge?new=article")
    else setDialog(what)
  }
  return (
    <>
      <MenuButton
        align="end"
        className="w-52"
        button={
          compact ? (
            <Button variant="ghost" size="icon" className="size-10" aria-label={t`New`} title={t`New`}>
              <PlusIcon />
            </Button>
          ) : (
            <Button variant="outline">
              <PlusIcon data-icon="inline-start" />
              {t`New`}
            </Button>
          )
        }
      >
        <NewItems broadcasts={broadcasts} onPick={pick} />
      </MenuButton>
      <Suspense fallback={null}>
        {dialog === "person" && <AddContactDialog onClose={() => setDialog(null)} />}
        {dialog === "broadcast" && <NewBroadcastDialog onClose={() => setDialog(null)} />}
      </Suspense>
    </>
  )
}
