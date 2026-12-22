import { pause } from "./helpers"

const gestures = ["pointerdown", "pointerup", "keydown"] as const

export class Sound {
  #context: AudioContext | null = null
  #enabled = false
  #playing = false

  enable(enabled: boolean): void {
    if (enabled === this.#enabled) return
    this.#enabled = enabled
    if (enabled) for (const type of gestures) document.addEventListener(type, this.#unlock, true)
    else this.#stopListening()
  }

  destroy(): void {
    this.enable(false)
    void this.#context?.close().catch(() => undefined)
    this.#context = null
  }

  async ready(): Promise<boolean> {
    const context = this.#context
    if (!context) return false
    await Promise.race([context.resume().catch(() => undefined), pause(1000)])
    return context === this.#context && context.state === "running"
  }

  rest(): void {
    if (!this.#playing) void this.#context?.suspend().catch(() => undefined)
  }

  play(): void {
    const context = this.#context
    if (!context || this.#playing) return
    this.#playing = true
    const start = context.currentTime
    const tone = context.createOscillator()
    const volume = context.createGain()
    tone.type = "sine"
    tone.frequency.setValueAtTime(660, start)
    tone.frequency.setValueAtTime(880, start + 0.12)
    volume.gain.setValueAtTime(0.0001, start)
    volume.gain.exponentialRampToValueAtTime(0.12, start + 0.02)
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.45)
    tone.connect(volume).connect(context.destination)
    tone.onended = () => {
      this.#playing = false
      this.rest()
    }
    tone.start(start)
    tone.stop(start + 0.5)
  }

  // Safari only starts audio from inside a gesture, so the context is opened here and rests until a reply.
  #unlock = (): void => {
    if (navigator.userActivation?.isActive === false || typeof AudioContext === "undefined") return
    const context = (this.#context ??= new AudioContext())
    void context
      .resume()
      .then(() => {
        this.#stopListening()
        this.rest()
      })
      .catch(() => undefined)
  }

  #stopListening(): void {
    for (const type of gestures) document.removeEventListener(type, this.#unlock, true)
  }
}
