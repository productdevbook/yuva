export const SHORTCUTS = {
  next: "j",
  reply: "r",
  note: "n",
  attach: "f",
  snooze: "s",
  hand: "a",
  take: "m",
  assignTeam: "M",
  labels: "l",
  fields: "d",
  progress: "o",
  sla: "w",
  close: "e",
  leave: "L",
  history: "h",
  contact: "c",
  more: ".",
  spam: "!",
  quoted: "q",
  discardSuggestion: "X",
  copyDetails: "y",
  search: "/",
  help: "?",
  previous: "k",
  contacts: "g c",
  conversations: "g i",
  mail: "g e",
  team: "g t",
  reports: "g r",
  assistants: "g a",
  mentions: "g m",
  feedback: "g f",
  find: "F",
  pin: "p",
  unread: "u",
  docs: "g d",
  broadcasts: "g b",
  analytics: "g n",
  status: "g s",
  helpCenter: "g k",
  roadmap: "g p",
  updates: "g w",
  discussion: "P",
  incident: "i",
  forward: "W",
  article: "H",
  design: "D",
  recipients: "C",
  signature: "S",
  sendAs: "A",
  idea: "b",
  createIssue: "t",
  linkIssue: "T",
  select: "x",
  linkSelected: "I",
  trash: "#",
  restore: "Z",
  deleteForever: "Delete",
  saveView: "V",
  replyAll: "R",
  expand: "E",
  emoji: ":",
  insert: ";",
  star: "*",
  filterLike: "G",
  editDraft: "O",
  changeTime: "Y",
  cancelSchedule: "U",
  sendAgain: "z",
  newMail: "N",
} as const

export const DISCUSSION_KEYS = {
  next: "j",
  previous: "k",
  reply: "r",
  replyTo: "R",
  answer: "a",
  approve: "y",
  hide: "x",
  spam: "!",
  title: "t",
  lock: "l",
  page: "o",
} as const

export const DOCS_KEYS = {
  pages: "1",
  discussions: "2",
  queue: "3",
  fromConversation: "c",
  install: "i",
  previousThread: "[",
  nextThread: "]",
} as const

export const BROADCAST_KEYS = {
  create: "c",
  design: "o",
  test: "t",
  send: "s",
  unschedule: "u",
  pause: "p",
  cancel: "X",
  report: "r",
  deliveries: "d",
  summary: "b",
  pace: "e",
  hours: "h",
} as const

export const ANALYTICS_KEYS = {
  add: "c",
} as const

export const TRIGGERED_KEYS = {
  create: "c",
  waiting: "w",
  edit: "E",
  stop: "X",
} as const

export const LIST_KEYS = {
  create: "c",
  import: "i",
  lists: "1",
  archived: "2",
  subscribers: "1",
  importTab: "2",
  growth: "3",
  form: "4",
  settings: "5",
  add: "a",
  export: "E",
} as const

export const DESIGN_KEYS = {
  create: "c",
  mine: "1",
  gallery: "2",
  archived: "a",
  search: "/",
} as const

export const STATUS_KEYS = {
  overview: "1",
  components: "2",
  subscribers: "3",
  settings: "4",
  newPage: "c",
  addComponent: "n",
  addSubscriber: "a",
  preview: "v",
  openPage: "o",
  publishPage: "P",
  previousPage: "[",
  nextPage: "]",
} as const

export const INCIDENT_KEYS = {
  previous: "[",
  next: "]",
  active: "1",
  scheduled: "2",
  past: "3",
  incident: "c",
  maintenance: "m",
  update: "r",
  publish: "p",
  resolve: "x",
  edit: "e",
  remove: "X",
  undoNotice: "u",
  link: "l",
  replyLinked: "R",
} as const

export const MONITOR_KEYS = {
  previous: "[",
  next: "]",
  all: "1",
  down: "2",
  up: "3",
  paused: "4",
  add: "n",
  edit: "e",
  pause: "p",
  incident: "c",
  remove: "X",
} as const

export const HELP_KEYS = {
  articles: "1",
  collections: "2",
  report: "3",
  settings: "4",
  newArticle: "n",
  newCollection: "c",
  search: "f",
  openPage: "o",
  preview: "v",
  publishCenter: "P",
  previous: "[",
  next: "]",
  unpublish: "u",
  remove: "X",
  moveUp: "ArrowUp",
  moveDown: "ArrowDown",
} as const

export const ROADMAP_KEYS = {
  newIdea: "i",
  board: "1",
  settings: "2",
  newBoard: "c",
  nextColumn: "ArrowRight",
  previousColumn: "ArrowLeft",
  open: "Enter",
  move: "m",
  moveBack: "[",
  moveForward: "]",
  openPage: "o",
  publicBoard: "P",
  replyLinked: "A",
  linkFeedback: "f",
  createIssue: "n",
  linkIssue: "N",
} as const

export const CHANGELOG_KEYS = {
  entries: "1",
  settings: "2",
  create: "c",
  manage: "m",
  newEntry: "n",
  openPage: "o",
  publish: "P",
  preview: "v",
} as const

export const ENTRY_KEYS = {
  schedule: "s",
  unpublish: "u",
  mail: "m",
  remove: "X",
  previous: "[",
  next: "]",
} as const

export const DESIGNER_KEYS = {
  edit: "1",
  desktop: "2",
  phone: "3",
  dark: "4",
  add: "a",
  theme: "t",
  image: "i",
  versions: "v",
  checks: "c",
  language: "l",
  addLanguage: "L",
} as const

export function keyLabel(k: string): string[] {
  if (k.includes(" ")) return k.split(" ").flatMap(keyLabel)
  return /^[A-Z]$/.test(k) ? ["⇧", k] : [k.toUpperCase()]
}

const apple = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)

export const mod = apple ? "⌘" : "Ctrl"

export const alt = apple ? "⌥" : "Alt"
