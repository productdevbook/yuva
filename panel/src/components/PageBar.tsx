import { Fragment } from "react"
import { Link } from "react-router"

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"

export type PathPart = { label: React.ReactNode; to?: string }

export function PageBar({ path, actions }: { path: PathPart[]; actions?: React.ReactNode }) {
  return (
    <div className="sticky top-0 z-20 flex h-[52px] shrink-0 items-center gap-4 border-b bg-background px-6">
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList className="flex-nowrap">
          {path.map((part, n) => (
            <Fragment key={n}>
              {n > 0 && <BreadcrumbSeparator>/</BreadcrumbSeparator>}
              <BreadcrumbItem className="min-w-0">
                {part.to && n < path.length - 1 ? (
                  <BreadcrumbLink render={<Link to={part.to} />} className="truncate">
                    {part.label}
                  </BreadcrumbLink>
                ) : (
                  <BreadcrumbPage className="truncate font-medium">{part.label}</BreadcrumbPage>
                )}
              </BreadcrumbItem>
            </Fragment>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
      <div className="flex items-center gap-2 empty:hidden">{actions}</div>
    </div>
  )
}
