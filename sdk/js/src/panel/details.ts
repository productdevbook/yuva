import type { MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { ApiError, type ClientContact, type ClientContactUpdate, type ClientInbox } from "../client/api"
import { el, textButton } from "./helpers"

type Need = "optional" | "required"

export interface Ask {
  name?: Need
  email?: Need
  before: boolean
  required: boolean
}

interface DetailsHost {
  t(descriptor: MessageDescriptor): string
  typed(): void
  submit(): void
  skip(): void
}

export function askFor(settings: ClientInbox["chat"]["pre_chat"], contact: ClientContact | null): Ask | null {
  if (!settings || contact?.identified) return null
  const need = (field: Need | "off", known: string | undefined) => (field === "off" || known ? undefined : field)
  const name = need(settings.name, contact?.name)
  const email = need(settings.email, contact?.email ?? contact?.typed_email)
  if (!name && !email) return null
  return {
    name,
    email,
    before: settings.timing === "before_first_message",
    required: name === "required" || email === "required",
  }
}

export function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text
  node.hidden = !text
}

export class Field {
  root = el("label")
  input = el("input", "field")
  invalid = false
  #label = el("span")
  #error = el("p", "error")

  constructor(id: string, changed: () => void) {
    this.#error.id = `yuva-${id}-error`
    this.#error.setAttribute("role", "alert")
    this.root.append(this.#label, this.input, this.#error)
    this.input.addEventListener("input", () => {
      this.invalid = false
      changed()
    })
  }

  get value(): string {
    return this.input.value.trim()
  }

  get valid(): boolean {
    return this.value !== "" && this.input.checkValidity()
  }

  draw(need: Need | undefined, label: string, error: string, busy: boolean): void {
    this.root.hidden = !need
    this.input.required = need === "required"
    this.input.readOnly = busy
    this.input.setAttribute("aria-invalid", String(this.invalid))
    if (this.invalid) this.input.setAttribute("aria-describedby", this.#error.id)
    else this.input.removeAttribute("aria-describedby")
    setText(this.#label, label)
    setText(this.#error, this.invalid ? error : "")
  }
}

export class Details {
  element = el("form", "card details")
  busy = false
  #host: DetailsHost
  #ask: Ask | null = null
  #failure: "failed" | "limited" | null = null
  #name = new Field("name", () => this.#changed())
  #email = new Field("email", () => this.#changed())
  #error = el("p", "error")
  #actions = el("div", "actions")
  #skip: HTMLButtonElement
  #save = el("button", "btn")

  constructor(host: DetailsHost) {
    this.#host = host
    this.#name.input.autocomplete = "name"
    this.#name.input.maxLength = 200
    this.#name.input.dir = "auto"
    this.#email.input.type = "email"
    this.#email.input.autocomplete = "email"
    this.#email.input.addEventListener("change", () => {
      if (!this.#ask?.before || !this.#email.value || this.#email.valid) return
      this.#email.invalid = true
      this.draw(this.#ask)
    })
    this.#error.setAttribute("role", "alert")
    this.#skip = textButton("", "link soft", () => host.skip())
    this.#save.type = "submit"
    this.#actions.append(this.#skip, this.#save)
    this.element.noValidate = true
    this.element.hidden = true
    this.element.append(this.#name.root, this.#email.root, this.#error, this.#actions)
    this.element.addEventListener("submit", (event) => {
      event.preventDefault()
      host.submit()
    })
  }

  #changed(): void {
    this.#failure = null
    this.draw(this.#ask)
    this.#host.typed()
  }

  draw(ask: Ask | null): void {
    this.#ask = ask
    this.element.hidden = !ask
    if (!ask) return
    const { t } = this.#host
    this.element.setAttribute("aria-busy", String(this.busy))
    this.#name.draw(
      ask.name,
      ask.name === "required" ? t(msg`Your name`) : t(msg`Your name (optional)`),
      t(msg`Enter your name.`),
      this.busy
    )
    this.#email.draw(
      ask.email,
      ask.email === "required" ? t(msg`E-mail address`) : t(msg`E-mail address (optional)`),
      t(msg`Enter a valid e-mail address.`),
      this.busy
    )
    const failures = {
      failed: msg`Could not save your details. Try again.`,
      limited: msg`Too many attempts. Wait a moment and try again.`,
    }
    setText(this.#error, this.#failure ? t(failures[this.#failure]) : "")
    this.#actions.hidden = ask.before
    setText(this.#skip, t(msg`Skip`))
    this.#skip.hidden = ask.required
    this.#skip.disabled = this.busy
    setText(this.#save, t(msg`Save`))
    this.#save.disabled = this.busy
  }

  complete(ask: Ask): boolean {
    return (ask.name !== "required" || this.#name.valid) && (ask.email !== "required" || this.#email.valid)
  }

  read(ask: Ask): ClientContactUpdate | null {
    const name = ask.name ? this.#name.value : ""
    const email = ask.email ? this.#email.value : ""
    const nothing = !ask.before && !name && !email
    this.#name.invalid = !name && (ask.name === "required" || (nothing && !!ask.name))
    this.#email.invalid = email ? !this.#email.valid : ask.email === "required" || (nothing && !ask.name)
    this.#failure = null
    if (this.#name.invalid || this.#email.invalid) return null
    return { name: name || undefined, email: email || undefined }
  }

  fail(error: unknown, { email }: ClientContactUpdate): void {
    const status = error instanceof ApiError ? error.status : 0
    if (status === 400 && email) this.#email.invalid = true
    else this.#failure = status === 429 ? "limited" : "failed"
  }

  focusInvalid(): void {
    const field = this.#name.invalid ? this.#name : this.#email.invalid ? this.#email : null
    field?.input.focus({ preventScroll: true })
  }

  clear(): void {
    for (const field of [this.#name, this.#email]) {
      field.input.value = ""
      field.invalid = false
    }
    this.#failure = null
  }
}
