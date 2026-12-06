import { LinkIncidentDialog } from "@/features/status/LinkIncidentDialog"
import { useConversationIncidents } from "@/features/status/linked"

export default function IncidentDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const incidents = useConversationIncidents(id).data ?? []
  return <LinkIncidentDialog conversationIds={[id]} linked={new Set(incidents.map((i) => i.id))} onClose={onClose} />
}
