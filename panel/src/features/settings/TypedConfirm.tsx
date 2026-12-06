import { useState } from "react"

import { LinkForm } from "@/features/linking/LinkForm"
import { TextField } from "@/features/settings/inputs"

export function TypedConfirm({
  title,
  description,
  label,
  expected,
  confirm,
  busy,
  error,
  children,
  onConfirm,
  onClose,
}: {
  title: React.ReactNode
  description: React.ReactNode
  label: React.ReactNode
  expected: string
  confirm: React.ReactNode
  busy: boolean
  error: unknown
  children?: React.ReactNode
  onConfirm: () => void
  onClose: () => void
}) {
  const [typed, setTyped] = useState("")
  return (
    <LinkForm
      title={title}
      description={description}
      submit={confirm}
      destructive
      busy={busy}
      ready={typed.trim().toLowerCase() === expected.trim().toLowerCase()}
      error={error}
      onSubmit={onConfirm}
      onClose={onClose}
    >
      {children}
      <TextField
        id="typed-confirm"
        label={label}
        autoFocus
        autoComplete="off"
        placeholder={expected}
        value={typed}
        onChange={setTyped}
      />
    </LinkForm>
  )
}
