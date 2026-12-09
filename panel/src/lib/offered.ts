export function offeredIn(item: { inbox_ids?: string[] }, inboxId: string) {
  return !item.inbox_ids?.length || item.inbox_ids.includes(inboxId)
}
