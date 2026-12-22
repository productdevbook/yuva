"use client"

import * as React from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { YuvaChatAiChoice, YuvaChatState } from "@/hooks/use-yuva-chat"
import { cn } from "@/lib/utils"
import { defaultYuvaChatLabels, type YuvaChatLabels } from "@/lib/yuva-chat-utils"

export interface YuvaChatAiLabelProps {
  labels?: Partial<YuvaChatLabels>
  className?: string
}

export function YuvaChatAiLabel({ labels, className }: YuvaChatAiLabelProps) {
  return (
    <Badge variant="outline" className={cn("px-1.5 py-0", className)}>
      {labels?.ai ?? defaultYuvaChatLabels.ai}
    </Badge>
  )
}

export interface YuvaChatAiConsentProps {
  chat: YuvaChatState
  labels?: Partial<YuvaChatLabels>
  lineId?: string
  disabled?: boolean
  onChoose?: (choice: YuvaChatAiChoice) => void
  className?: string
}

export function YuvaChatAiConsent({
  chat,
  labels: custom,
  lineId,
  disabled,
  onChoose,
  className,
}: YuvaChatAiConsentProps) {
  const labels = React.useMemo(() => ({ ...defaultYuvaChatLabels, ...custom }), [custom])
  const ownId = React.useId()
  const id = lineId ?? ownId
  const ai = chat.aiFirst
  if (!ai) return null
  const line = (
    <p id={id} className={cn("text-xs text-muted-foreground", !ai.ask_consent && className)}>
      {labels.aiFirst}
      {ai.privacy_url && /^https?:/i.test(ai.privacy_url) && (
        <>
          {" "}
          <a href={ai.privacy_url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-3">
            {labels.privacyPolicy}
          </a>
        </>
      )}
    </p>
  )
  if (!ai.ask_consent) return line
  const option = (choice: YuvaChatAiChoice, label: string) => (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled}
      aria-pressed={chat.aiChoice === choice}
      className="h-auto min-h-8 flex-auto whitespace-normal aria-pressed:border-primary aria-pressed:ring-1 aria-pressed:ring-primary"
      onClick={() => {
        chat.chooseAi(choice)
        onChoose?.(choice)
      }}
    >
      {label}
    </Button>
  )
  return (
    <div role="group" aria-labelledby={id} className={cn("flex flex-col gap-2.5 rounded-lg border p-3", className)}>
      {line}
      <div className="flex flex-wrap gap-2">
        {option("agent", labels.aiAsk)}
        {option("person", labels.askPerson)}
      </div>
    </div>
  )
}

export interface YuvaChatAskPersonProps {
  chat: YuvaChatState
  labels?: Partial<YuvaChatLabels>
  onAsk?: () => void
  className?: string
}

export function YuvaChatAskPerson({ chat, labels: custom, onAsk, className }: YuvaChatAskPersonProps) {
  const labels = React.useMemo(() => ({ ...defaultYuvaChatLabels, ...custom }), [custom])
  if (!chat.canAskPerson) return null
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn("self-center text-muted-foreground", className)}
      onClick={() => {
        void chat.askPerson(labels.askPersonMessage)
        onAsk?.()
      }}
    >
      {labels.askPerson}
    </Button>
  )
}
