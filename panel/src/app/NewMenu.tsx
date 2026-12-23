import { useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { Suspense, useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import type { NewThing } from "@/app/NewItems"
import { scoped } from "@/app/places"
import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { useInboxLink } from "@/features/inbox/address"
import { lazy } from "@/lib/lazy"
import { useProduct } from "@/lib/products"
import { useSession } from "@/lib/session"

const NewItems = lazy(() => import("@/app/NewItems").then((m) => ({ default: m.NewItems })))
const AddContactDialog = lazy(() =>
  import("@/features/contact/AddContactDialog").then((m) => ({ default: m.AddContactDialog }))
)
const NewBroadcastDialog = lazy(() =>
  import("@/features/broadcasts/NewBroadcastDialog").then((m) => ({ default: m.NewBroadcastDialog }))
)

export function NewMenu({ compact, tool }: { compact?: boolean; tool?: boolean }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const inboxLink = useInboxLink()
  const { canManage, membership } = useSession()
  const { id, product } = useProduct()
  const [dialog, setDialog] = useState<"person" | "broadcast" | null>(null)
  const broadcasts = canManage && membership.workspace.broadcasts?.mode !== "off"
  const pick = (what: NewThing) => {
    if (what === "mail") void navigate(inboxLink({ new: "1" }))
    else if (what === "article") void navigate(scoped("/knowledge?new=article", id))
    else if (what === "incident") void navigate(scoped("/status?new=incident", id))
    else if (what === "update") void navigate(scoped("/updates?new=1", id))
    else setDialog(what)
  }
  return (
    <>
      <MenuButton
        align={tool ? "start" : "end"}
        className="w-64"
        button={
          tool ? (
            <button type="button" aria-label={t`Create`} title={t`Create`}>
              <PlusIcon aria-hidden className="y-i" size={16} />
            </button>
          ) : compact ? (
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
        <NewItems broadcasts={broadcasts} product={product?.inbox} onPick={pick} />
      </MenuButton>
      <Suspense fallback={null}>
        {dialog === "person" && <AddContactDialog onClose={() => setDialog(null)} />}
        {dialog === "broadcast" && <NewBroadcastDialog onClose={() => setDialog(null)} />}
      </Suspense>
    </>
  )
}
