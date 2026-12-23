import { Link } from "@hamur/adapter-react"

export type PageTab = { key: string; to: string; label: React.ReactNode; count?: React.ReactNode }

export function PageTabs({ label, tabs, current }: { label: string; tabs: PageTab[]; current: string | null }) {
  return (
    <nav aria-label={label} className="y-ptabs mb-0">
      {tabs.map((tab) => (
        <Link key={tab.key} to={tab.to} aria-current={tab.key === current ? "page" : undefined}>
          {tab.label}
          {tab.count}
        </Link>
      ))}
    </nav>
  )
}
