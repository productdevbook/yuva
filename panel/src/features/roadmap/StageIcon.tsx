import { CircleCheckIcon, CircleDashedIcon, CircleDotDashedIcon, CircleIcon, CircleSlashIcon } from "lucide-react"

import type { IdeaStage } from "@/lib/api"
import { cn } from "@/lib/utils"

export function StageIcon({ stage }: { stage: IdeaStage }) {
  const Icon = {
    ideas: CircleIcon,
    planned: CircleDashedIcon,
    in_progress: CircleDotDashedIcon,
    shipped: CircleCheckIcon,
    closed: CircleSlashIcon,
  }[stage]
  return (
    <Icon
      aria-hidden
      className={cn(
        stage === "planned" && "text-chart-2",
        stage === "in_progress" && "text-warn",
        stage === "shipped" && "text-good",
        (stage === "ideas" || stage === "closed") && "text-muted-foreground"
      )}
    />
  )
}
