import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"

function Tip({ label, button }: { label: string; button: React.ReactElement<React.ComponentProps<"button">> }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger render={button} />
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

export function withTip(label: string, button: React.ReactElement<React.ComponentProps<"button">>) {
  return <Tip label={label} button={button} />
}
