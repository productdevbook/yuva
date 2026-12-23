export function EmptyPage({
  title,
  text,
  action,
}: {
  icon?: React.ReactNode
  title: React.ReactNode
  text?: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <div className="y-empty flex-1 justify-center">
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action && <div className="mt-2 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  )
}
