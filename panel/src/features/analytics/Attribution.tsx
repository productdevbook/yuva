import { useGeoAttribution } from "@/features/analytics/queries"

export function Attribution({ propertyId }: { propertyId: string }) {
  const a = useGeoAttribution(propertyId)
  if (!a) return null
  return (
    <p className="text-xs text-muted-foreground">
      {a.url ? (
        <a href={a.url} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
          {a.text}
        </a>
      ) : (
        a.text
      )}
    </p>
  )
}
