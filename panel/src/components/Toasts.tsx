import { useLingui } from "@lingui/react/macro"
import { useEffect } from "react"

import {
  Toast,
  toast,
  ToastAction,
  ToastClose,
  ToastContent,
  ToastPortal,
  ToastProvider,
  ToastTitle,
  ToastViewport,
  useToastManager,
} from "@/components/ui/toast"
import { connectToasts } from "@/lib/toast"

function List() {
  const { t } = useLingui()
  return useToastManager().toasts.map((item) => (
    <Toast key={item.id} toast={item}>
      <ToastContent>
        <ToastTitle className="min-w-0 flex-1" />
        <ToastAction />
        <ToastClose aria-label={t`Close`} />
      </ToastContent>
    </Toast>
  ))
}

export function Toasts() {
  const { t } = useLingui()
  useEffect(
    () =>
      connectToasts((title, { id, duration, action, onDismiss }) => {
        toast.add({
          id,
          title,
          timeout: Number.isFinite(duration) ? duration : 0,
          onClose: onDismiss,
          actionProps: action && {
            children: action.label,
            onClick: () => {
              toast.close(id)
              action.onAction()
            },
          },
        })
      }),
    []
  )
  return (
    <ToastProvider toastManager={toast}>
      <ToastPortal>
        <ToastViewport aria-label={t`Notifications`} className="bottom-[calc(1rem+var(--tab-inset))]">
          <List />
        </ToastViewport>
      </ToastPortal>
    </ToastProvider>
  )
}
