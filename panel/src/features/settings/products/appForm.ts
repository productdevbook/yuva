import type { AppChannel, AppChannelInput, AppPlatform } from "@/lib/api"
import { PLATFORMS } from "@/lib/enums"

export type AppForm = { allowAnonymous: boolean; askEmail: boolean; platforms: AppPlatform[]; touched: boolean }

export function appForm(c?: AppChannel): AppForm {
  return {
    allowAnonymous: c?.allow_anonymous ?? false,
    askEmail: c?.ask_email_offline ?? true,
    platforms: c?.platforms ?? ["ios", "android"],
    touched: false,
  }
}

export function appChannelInput(f: AppForm): AppChannelInput | null {
  if (f.platforms.length === 0) return null
  return {
    allow_anonymous: f.allowAnonymous,
    ask_email_offline: f.askEmail,
    platforms: PLATFORMS.filter((p) => f.platforms.includes(p)),
  }
}
