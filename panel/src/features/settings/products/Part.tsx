import { CardBody, CardFoot, CardHeading, SettingsCard } from "@/components/SettingsCard"

export function Part({
  id,
  title,
  text,
  note,
  actions,
  after,
  children,
}: {
  id?: string
  title: React.ReactNode
  text?: React.ReactNode
  note?: React.ReactNode
  actions?: React.ReactNode
  after?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <SettingsCard id={id}>
      <CardBody>
        <CardHeading title={title} text={text} />
        {children}
      </CardBody>
      {after}
      {(note || actions) && <CardFoot note={note}>{actions}</CardFoot>}
    </SettingsCard>
  )
}
