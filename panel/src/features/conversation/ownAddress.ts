import { useChannelMap, useInboxes } from "@/lib/workspace"

export function useOwnAddress() {
  const channels = useChannelMap()
  const inboxes = useInboxes().data
  const own = new Set([
    ...[...channels.values()].flatMap((c) => [c.email?.address, c.email?.from_address]),
    ...(inboxes ?? []).flatMap((i) => i.mailbox?.addresses ?? []),
  ])
  return (address: string) => {
    const [local, domain] = address.toLowerCase().split("@")
    return [`${local}@${domain}`, `${local.split("+")[0]}@${domain}`, `*@${domain}`].some((a) => own.has(a))
  }
}
