export function broadcastLink(id: string, tab?: string) {
  return `/broadcasts/${id}${tab ? `?tab=${tab}` : ""}`
}
