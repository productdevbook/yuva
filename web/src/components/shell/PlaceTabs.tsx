import { OverflowTabs } from "@/components/common/OverflowTabs"
import { usePlaces } from "@/components/shell/places"
import { useIsPhone } from "@/hooks/use-media-query"
import { useOptionalSession } from "@/lib/session"

const tabClass =
  "flex shrink-0 items-center rounded-md px-2 py-1 text-body whitespace-nowrap text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-popup-open:text-foreground aria-[current=page]:font-semibold aria-[current=page]:text-foreground"

function Tabs({ children }: { children: React.ReactNode }) {
  const { current, page } = usePlaces()
  const phone = useIsPhone()
  if (!current || current.pages.length < 2 || (phone && current.key === "settings")) return children
  return (
    <>
      <h1 className="sr-only">{page?.label}</h1>
      <OverflowTabs
        items={current.pages.map((p) => ({ key: p.key, label: p.label, to: p.to, testId: `place-${p.key}` }))}
        current={page?.key ?? null}
        label={current.label}
        tabClass={tabClass}
        gap="gap-1"
        testId="place-tabs"
        moreTestId="place-tabs-more"
        className="-ms-2 me-0 min-w-0 flex-1 px-0"
      />
    </>
  )
}

export function PlaceTabs({ children }: { children: React.ReactNode }) {
  return useOptionalSession() ? <Tabs>{children}</Tabs> : children
}
