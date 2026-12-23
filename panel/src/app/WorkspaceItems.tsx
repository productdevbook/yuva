import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useQueryClient } from "@tanstack/react-query"
import { CheckIcon, CompassIcon, LayoutGridIcon, PlusIcon, UserPlusIcon } from "lucide-react"
import { useEffect } from "react"
import { useRoute, useRouter } from "@hamur/adapter-react"

import { placeAt, scoped, usePlaces } from "@/app/places"
import { ProductItems } from "@/app/ProductItems"
import { WorkspaceMark } from "@/app/WorkspaceMenu"
import { ProductMark } from "@/components/ProductMark"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import { useCounts } from "@/features/inbox/queries"
import { useHome } from "@/features/overview/queries"
import { useSignup } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { useProduct, useProducts } from "@/lib/products"
import { meKey, useSession } from "@/lib/session"

function Products() {
  const products = useProducts()
  const { id, product } = useProduct()
  const { path } = useRoute()
  const places = usePlaces()
  const { navigate } = useRouter()
  if (!products || products.length < 2) return null
  const pick = (next: string) => {
    const place = placeAt(places, path)
    const home = path === "/" || path.startsWith("/products/") || !place
    void navigate(home ? (next ? `/products/${next}` : "/") : scoped(place.to, next))
  }
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuSub>
        <DropdownMenuSubTrigger className="gap-2">
          {product ? <ProductMark inbox={product.inbox} size="xs" /> : <LayoutGridIcon />}
          <span className="min-w-0 flex-1 truncate">{product ? product.inbox.name : <Trans>All products</Trans>}</span>
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="min-w-64">
          <ProductItems products={products} current={id} onPick={pick} />
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  )
}

export function WorkspaceItems() {
  const { i18n } = useLingui()
  const qc = useQueryClient()
  const { me, membership, switchWorkspace, canManage } = useSession()
  const { navigate } = useRouter()
  const open = useSignup() === "open"
  const { role } = useEnumText()
  const waiting = useCounts(undefined, null).data?.all ?? 0
  const setup = useHome().data?.setup?.items
  const current = membership.workspace
  const done = setup?.filter((s) => s.done).length ?? 0
  const number = new Intl.NumberFormat(i18n.locale, { notation: "compact" })
  useEffect(() => void qc.invalidateQueries({ queryKey: meKey }), [qc])
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel>
          <Trans>Your workspaces</Trans>
        </DropdownMenuLabel>
        {me.memberships.map((m) => {
          const here = m.workspace.id === current.id
          return (
            <DropdownMenuItem
              key={m.workspace.id}
              aria-current={here ? "true" : undefined}
              onClick={() => {
                if (!here) switchWorkspace(m.workspace.id)
              }}
            >
              <WorkspaceMark name={m.workspace.name} logo={m.workspace.logo_url} className="size-6 text-xs" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{m.workspace.name}</span>
                <span className="truncate text-xs text-ink-quiet">
                  {role[m.role]}
                  {here && waiting > 0 && (
                    <>
                      {" · "}
                      <Plural
                        value={waiting}
                        one="# conversation waiting for a reply"
                        other="# conversations waiting for a reply"
                      />
                    </>
                  )}
                </span>
              </span>
              {here ? (
                <CheckIcon className="text-good" />
              ) : (
                m.unread > 0 && (
                  <span className="text-xs font-medium text-ink-quiet tabular-nums">{number.format(m.unread)}</span>
                )
              )}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuGroup>
      <Products />
      {open && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => void navigate("/workspaces/new")}>
            <PlusIcon />
            <Trans>New workspace</Trans>
          </DropdownMenuItem>
        </>
      )}
      {canManage && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => void navigate("/setup")}>
              <CompassIcon />
              <Trans>Setup</Trans>
              {setup && (
                <DropdownMenuShortcut className="tracking-normal tabular-nums">
                  {done} / {setup.length}
                </DropdownMenuShortcut>
              )}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => void navigate("/team/invites")}>
              <UserPlusIcon />
              <Trans>Invite your team</Trans>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </>
      )}
    </>
  )
}
