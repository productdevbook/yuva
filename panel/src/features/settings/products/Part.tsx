import { Card, CardBody, CardFoot, CardHeading } from "@/components/SettingsCard"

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
    <Card bare id={id}>
      <CardBody>
        <CardHeading title={title} text={text} />
        {children}
      </CardBody>
      {after}
      {(note || actions) && <CardFoot note={note}>{actions}</CardFoot>}
    </Card>
  )
}
