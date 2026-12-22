export const topics = ["release", "intro", "analytics", "mobile"] as const
export type Topic = (typeof topics)[number]
