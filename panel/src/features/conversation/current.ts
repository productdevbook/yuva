import { createContext, useContext } from "react"

import type { AiDrafts } from "@/features/conversation/ai/useAiDrafts"
import type { ConversationActions } from "@/features/conversation/actions"
import type { Changes } from "@/features/conversation/useChanges"
import type { Channel, Contact, Conversation, Inbox } from "@/lib/api"

export type Current = {
  c: Conversation
  contact?: Contact
  channel?: Channel
  inbox?: Inbox
  name: string
  letters: boolean
  trashed: boolean
  editable: boolean
  actions: ConversationActions
  changes: Changes
  ai: AiDrafts
}

export const CurrentContext = createContext<Current | null>(null)

export function useCurrent() {
  const current = useContext(CurrentContext)
  if (!current) throw new Error("no conversation is open")
  return current
}
