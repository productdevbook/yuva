import type { MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { failureOf, type ClientContact, type ClientTranscript } from "../client/api"
import { Field, setText } from "./details"
import { el, textButton } from "./helpers"

type State = "form" | "sending" | "sent" | "confirm" | "limited" | "refused" | "failed"

interface Sending {
  run: number
  asks: boolean
  address: string
}

interface TranscriptHost {
  t(descriptor: MessageDescriptor): string
  contact(): ClientContact | null
  send(id: string, email: string): Promise<ClientTranscript>
  refresh(): Promise<unknown>
  changed(): void
}

export class Transcript {
  element = el("form", "card details")
  #host: TranscriptHost
  #id: string | null = null
  #state: State = "form"
  #asks = false
  #address = ""
  #unconfirmed: State = "limited"
  #run = 0
  #runs = 0
  #sending = new Map<string, Sending>()
  #email = new Field("transcript", () => {
    this.#state = "form"
    this.draw(this.#id)
  })
  #title = el("b")
  #note = el("p")
  #actions = el("div", "actions")
  #close: HTMLButtonElement
  #submit = el("button", "btn")

  constructor(host: TranscriptHost) {
    this.#host = host
    this.#email.input.type = "email"
    this.#email.input.autocomplete = "email"
    this.#note.setAttribute("role", "status")
    this.#close = textButton("", "link soft", () => {
      this.close()
      host.changed()
    })
    this.#submit.type = "submit"
    this.#submit.dataset.key = "transcript-send"
    this.#actions.append(this.#close, this.#submit)
    this.element.noValidate = true
    this.element.hidden = true
    this.element.append(this.#title, this.#note, this.#email.root, this.#actions)
    this.element.addEventListener("submit", (event) => {
      event.preventDefault()
      void this.#send()
    })
  }

  open(id: string): void {
    const contact = this.#host.contact()
    this.close()
    this.#id = id
    const sending = this.#sending.get(id)
    if (sending) {
      this.#run = sending.run
      this.#asks = sending.asks
      this.#address = this.#email.input.value = sending.address
      this.#state = "sending"
      return this.#host.changed()
    }
    this.#asks = !contact?.email
    this.#email.input.value = contact?.typed_email ?? ""
    if (!this.#asks) return void this.#send()
    this.#host.changed()
    this.#email.input.focus({ preventScroll: true })
  }

  close(): void {
    this.#run = 0
    this.#id = null
    this.#state = "form"
    this.#email.invalid = false
  }

  async #send(): Promise<void> {
    const id = this.#id
    if (!id || this.#state === "sending") return
    if (this.#asks && !this.#email.valid) return this.#refuse()
    const address = this.#asks ? this.#email.value : (this.#host.contact()?.email ?? this.#address)
    const run = ++this.#runs
    this.#run = run
    this.#address = address
    this.#state = "sending"
    this.#sending.set(id, { run, asks: this.#asks, address })
    this.#host.changed()
    let next: State
    try {
      next = (await this.#host.send(id, address)).state === "sent" ? "sent" : "confirm"
      if (next === "confirm") {
        const unconfirmed = await this.#host.refresh().then(
          (): State => "limited",
          (): State => "confirm"
        )
        if (run === this.#run) this.#unconfirmed = unconfirmed
      }
    } catch (error) {
      const { status, code } = failureOf(error)
      if (run !== this.#run) return
      if (status === 400) {
        this.#asks = true
        this.#email.input.value = address
        this.#state = "form"
        return this.#refuse()
      }
      next = code === "suppressed" ? "refused" : status === 429 ? "limited" : "failed"
      if (next === "refused") {
        this.#asks = true
        this.#email.input.value = address
      }
    } finally {
      this.#sending.delete(id)
    }
    if (run !== this.#run) return
    this.#state = next
    this.#host.changed()
  }

  #refuse(): void {
    this.#email.invalid = true
    this.#host.changed()
    this.#email.input.focus({ preventScroll: true })
  }

  // The server answers `confirm_email` whether or not a link went out; the contact says which.
  #shown(): State {
    if (this.#state !== "confirm") return this.#state
    const confirmation = this.#host.contact()?.email_confirmation
    if (!confirmation || confirmation.email.toLowerCase() !== this.#address.toLowerCase()) return this.#unconfirmed
    if (confirmation.state === "sent") this.#unconfirmed = "confirm"
    else if (confirmation.state === "confirmed") this.#unconfirmed = "sent"
    else if (confirmation.state === "undeliverable") this.#unconfirmed = "refused"
    return this.#unconfirmed
  }

  draw(id: string | null): void {
    this.element.hidden = !id || id !== this.#id
    if (this.element.hidden) return
    const { t } = this.#host
    const state = this.#shown()
    const address = this.#address
    const busy = state === "sending"
    const done = state === "sent" || state === "confirm"
    const title = t(msg`E-mail me this conversation`)
    const notes: Record<State, string> = {
      form: "",
      sending: "",
      sent: t(msg`Sent to ${address}`),
      confirm: t(msg`Check your e-mail to confirm`),
      limited: t(msg`Try again later`),
      refused: t(msg`This address cannot receive mail`),
      failed: t(msg`Could not send. Try again.`),
    }
    this.element.setAttribute("aria-label", title)
    this.element.setAttribute("aria-busy", String(busy))
    setText(this.#title, title)
    this.#note.className = done ? "hint" : "error"
    setText(this.#note, notes[state])
    this.#email.draw(
      this.#asks && !done ? "required" : undefined,
      t(msg`E-mail address`),
      t(msg`Enter a valid e-mail address.`),
      busy
    )
    setText(this.#close, done || state === "limited" ? t(msg`Dismiss`) : t(msg`Cancel`))
    setText(
      this.#submit,
      busy
        ? t(msg`Sending…`)
        : state === "failed"
          ? t(msg`Try again`)
          : done || (state === "limited" && !this.#asks)
            ? ""
            : t(msg`Send`)
    )
    this.#submit.disabled = busy
  }
}
