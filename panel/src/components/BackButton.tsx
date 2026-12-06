import { ChevronLeftIcon } from "lucide-react"

import { Button } from "@/components/ui/button"

export function BackButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <Button variant="ghost" size="sm" className="-ms-2 self-start text-muted-foreground" onClick={onClick}>
      <ChevronLeftIcon data-icon="inline-start" className="rtl:rotate-180" />
      {children}
    </Button>
  )
}
