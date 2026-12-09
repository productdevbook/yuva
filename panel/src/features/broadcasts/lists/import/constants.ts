import type { ApiError } from "@/lib/api"

export const MAX_CONSTANTS = 10

export function problemText(err: ApiError) {
  return err.detail ?? err.message
}
