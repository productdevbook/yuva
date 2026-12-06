import { useEffect } from "react"

import type { SHORTCUTS } from "@/components/common/shortcuts"
import type { ReplyChoice } from "@/features/conversation/composer/choices"
import { useLatest } from "@/hooks/use-latest"

export type CommandName = Extract<
  keyof typeof SHORTCUTS,
  | "reply"
  | "replyAll"
  | "note"
  | "attach"
  | "snooze"
  | "hand"
  | "take"
  | "assignTeam"
  | "labels"
  | "fields"
  | "progress"
  | "sla"
  | "close"
  | "leave"
  | "history"
  | "contact"
  | "more"
  | "spam"
  | "quoted"
  | "expand"
  | "discardSuggestion"
  | "find"
  | "pin"
  | "star"
  | "unread"
  | "discussion"
  | "incident"
  | "forward"
  | "filterLike"
  | "article"
  | "design"
  | "recipients"
  | "signature"
  | "sendAs"
  | "idea"
  | "createIssue"
  | "linkIssue"
  | "emoji"
  | "insert"
  | "editDraft"
  | "changeTime"
  | "cancelSchedule"
  | "sendAgain"
  | "trash"
  | "restore"
>

export type Commands = Partial<Record<CommandName, () => void>>

let active: { current: Commands } | null = null

export function useCommandHandlers(handlers: Commands) {
  const ref = useLatest(handlers)
  useEffect(() => {
    active = ref
    return () => {
      if (active === ref) active = null
    }
  }, [ref])
}

export function runCommand(name: CommandName) {
  active?.current[name]?.()
}

type Insert = (choice: ReplyChoice) => void

let inserter: { current: Insert } | null = null

export function useInsertHandler(handler: Insert) {
  const ref = useLatest(handler)
  useEffect(() => {
    inserter = ref
    return () => {
      if (inserter === ref) inserter = null
    }
  }, [ref])
}

export function runInsert(choice: ReplyChoice) {
  inserter?.current(choice)
}

export function hasCommand(name: CommandName) {
  return !!active?.current[name]
}
