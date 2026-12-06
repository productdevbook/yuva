import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Message as MessageFrame, MessageContent, MessageFooter, MessageHeader } from "@/components/ui/message"
import { cn } from "@/lib/utils"

export const bubbleTint = {
  customer: undefined,
  team: "*:data-[slot=bubble-content]:bg-team",
  note: "*:data-[slot=bubble-content]:bg-note",
  draft: undefined,
  failed: undefined,
}

export function Said({
  id,
  team,
  tint = team ? "team" : "customer",
  who,
  label,
  time,
  menu,
  footer,
  found,
  faded,
  text,
  children,
}: {
  id?: string
  team: boolean
  tint?: "customer" | "team" | "note" | "draft" | "failed"
  who?: React.ReactNode
  label?: React.ReactNode
  time?: React.ReactNode
  menu?: React.ReactNode
  footer?: React.ReactNode
  found?: boolean
  faded?: boolean
  text?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <MessageFrame
      role="article"
      tabIndex={-1}
      align={team ? "end" : "start"}
      className={cn("outline-none", faded && "opacity-60")}
      data-message-id={id}
    >
      <MessageContent className="gap-1.5">
        {who && (
          <MessageHeader className="gap-1.5">
            <span className="truncate text-foreground">{who}</span>
            {label && <span className="shrink-0">{label}</span>}
            {time}
          </MessageHeader>
        )}
        {(text || menu) && (
          <div className={cn("flex w-full min-w-0 items-center gap-1", team && "flex-row-reverse")}>
            {text && (
              <Bubble
                variant={tint === "draft" ? "outline" : tint === "failed" ? "destructive" : "muted"}
                align={team ? "end" : "start"}
                className={bubbleTint[tint]}
              >
                <BubbleContent
                  dir="auto"
                  className={cn("text-[15px] leading-relaxed whitespace-pre-wrap", found && "ring-2 ring-ring")}
                >
                  {text}
                </BubbleContent>
              </Bubble>
            )}
            {menu}
          </div>
        )}
        {children}
        {footer && <MessageFooter className="gap-1">{footer}</MessageFooter>}
      </MessageContent>
    </MessageFrame>
  )
}
