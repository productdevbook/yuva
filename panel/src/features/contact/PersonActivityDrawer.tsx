import { Trans } from "@lingui/react/macro"

import { SheetPage } from "@/components/SheetPage"
import { PersonActivity } from "@/features/contact/PersonActivity"
import { PersonDevice } from "@/features/contact/PersonDevice"
import { PersonVisits } from "@/features/contact/PersonVisits"
import type { Contact } from "@/lib/api"

export function PersonActivityDrawer({ contact, onClose }: { contact: Contact; onClose: () => void }) {
  return (
    <SheetPage title={<Trans>Activity</Trans>} onClose={onClose}>
      <PersonActivity contact={contact} />
      <PersonVisits contactId={contact.id} />
      {contact.client_info && <PersonDevice info={contact.client_info} />}
    </SheetPage>
  )
}
