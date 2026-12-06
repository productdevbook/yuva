export function idempotencyKey(key: string, part: string, body: unknown) {
  let h = 5381
  for (const c of JSON.stringify(body)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0
  return `${key}:${part}:${h.toString(36)}`
}
