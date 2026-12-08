export type CreatedKey = { secret: string; name: string }

let created: CreatedKey | null = null
let webhookSecret: { id: string; secret: string } | null = null

export function keepCreated(k: CreatedKey | null) {
  created = k
}

export function createdKey() {
  return created
}

export function keepWebhookSecret(s: { id: string; secret: string } | null) {
  webhookSecret = s
}

export function newWebhookSecret(id: string) {
  return webhookSecret?.id === id ? webhookSecret.secret : ""
}
