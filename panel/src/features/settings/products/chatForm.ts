import {
  ApiError,
  type ChatChannel,
  type ChatChannelInput,
  type ChatLauncherPosition,
  type ChatPreChatField,
  type ChatPreChatTiming,
  type DiscussionMode,
} from "@/lib/api"

export const MAX_ORIGINS = 20
const DEFAULT_COLOR = "#d4431c"
export const POSITIONS: ChatLauncherPosition[] = ["right", "left"]
export const DISCUSSION_MODES: DiscussionMode[] = ["off", "moderated", "open"]

export const PRE_CHAT_FIELDS: ChatPreChatField[] = ["off", "optional", "required"]
export const PRE_CHAT_TIMINGS: ChatPreChatTiming[] = ["before_first_message", "after_first_message"]

export type ChatForm = {
  origins: string
  allowAnonymous: boolean
  askEmailOffline: boolean
  askName: ChatPreChatField
  askEmail: ChatPreChatField
  askWhen: ChatPreChatTiming
  replyPreview: boolean
  replySound: boolean
  greeting: string
  position: ChatLauncherPosition
  customColor: boolean
  color: string
  discussions: DiscussionMode
  announceUpdates: boolean
  touched: boolean
}

export function chatForm(c?: ChatChannel): ChatForm {
  return {
    origins: c?.allowed_origins.join("\n") ?? "",
    allowAnonymous: c?.allow_anonymous ?? false,
    askEmailOffline: c?.ask_email_offline ?? true,
    askName: c?.pre_chat.name ?? "off",
    askEmail: c?.pre_chat.email ?? "off",
    askWhen: c?.pre_chat.timing ?? "before_first_message",
    replyPreview: c?.reply_preview ?? true,
    replySound: c?.reply_sound ?? false,
    greeting: c?.greeting ?? "",
    position: c?.launcher.position ?? "right",
    customColor: !!c?.launcher.color,
    color: c?.launcher.color ?? DEFAULT_COLOR,
    discussions: c?.discussions ?? "moderated",
    announceUpdates: c?.announce_updates ?? false,
    touched: false,
  }
}

function normalizeOrigin(raw: string): string | null {
  const v = raw.trim().replace(/\/$/, "")
  if (!/^https?:\/\/[^/?#\s]+$/i.test(v)) return null
  try {
    const u = new URL(v)
    if (u.username || u.password) return null
    return u.origin.length <= 300 ? u.origin : null
  } catch {
    return null
  }
}

export type ChatInputResult =
  | { ok: true; value: ChatChannelInput }
  | { ok: false; empty: boolean; tooMany: boolean; bad: string[] }

export function chatChannelInput(f: ChatForm, stored?: ChatChannel): ChatInputResult {
  const s = stored && chatForm(stored)
  const lines = f.origins
    .split(/[\n,]+/)
    .map((x) => x.trim())
    .filter(Boolean)
  const bad = lines.filter((l) => !normalizeOrigin(l))
  const origins = [...new Set(lines.map(normalizeOrigin).filter((x): x is string => !!x))]
  if (bad.length > 0 || origins.length === 0 || origins.length > MAX_ORIGINS) {
    return { ok: false, empty: lines.length === 0, tooMany: origins.length > MAX_ORIGINS, bad }
  }
  return {
    ok: true,
    value: {
      allowed_origins: origins,
      allow_anonymous: f.allowAnonymous,
      ask_email_offline: f.askEmailOffline,
      ...(s && s.askName === f.askName && s.askEmail === f.askEmail && s.askWhen === f.askWhen
        ? {}
        : { pre_chat: { name: f.askName, email: f.askEmail, timing: f.askWhen } }),
      ...(s?.replyPreview === f.replyPreview ? {} : { reply_preview: f.replyPreview }),
      ...(s?.replySound === f.replySound ? {} : { reply_sound: f.replySound }),
      greeting: f.greeting.trim(),
      launcher: { position: f.position, ...(f.customColor ? { color: f.color.toLowerCase() } : {}) },
      discussions: f.discussions,
      announce_updates: f.announceUpdates,
    },
  }
}

export type ChatField =
  | "allowed_origins"
  | "greeting"
  | "launcher.color"
  | "launcher.position"
  | "pre_chat.name"
  | "pre_chat.email"
  | "pre_chat.timing"

export function chatErrorField(err: unknown): ChatField | null {
  if (!(err instanceof ApiError) || err.status !== 400 || !err.detail) return null
  const m = /\bchat\.([a-z_]+(?:\.[a-z_]+)?)/.exec(err.detail)
  return (m?.[1] as ChatField | undefined) ?? null
}
