import { items } from "#app/lib/shadcn"

export const entries = () => items().map((item) => ({ slug: item.name }))
export const dynamicParams = false
