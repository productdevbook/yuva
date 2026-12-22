interface Props {
  html: string
  className?: string
}

export default function Svg({ html, className }: Props) {
  return (
    <span
      className={className}
      style={className ? undefined : { display: "contents" }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
