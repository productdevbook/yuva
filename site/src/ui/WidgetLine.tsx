import type { StatusCopy } from "#app/copy/status"

interface Props {
  t: StatusCopy["apps"]["widget"]
}

export default function WidgetLine({ t }: Props) {
  return (
    <div
      className="mx-auto flex w-full max-w-sm flex-col overflow-hidden rounded-[1.25rem] border border-rule bg-paper shadow-paper"
      role="img"
      aria-label={t.alt}
    >
      <div aria-hidden="true" className="flex flex-col">
        <div className="px-5 pt-5 pb-4">
          <p className="text-xl font-semibold">{t.title}</p>
        </div>
        <div className="mx-3 flex items-start gap-3 rounded-xl bg-amber-50 py-3 ps-3.5 pe-2 text-zinc-900 dark:bg-amber-950/50 dark:text-zinc-100">
          <span className="mt-2 size-2 shrink-0 rounded-full bg-amber-500"></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{t.line}</p>
            <p className="mt-0.5 text-[0.8rem] text-zinc-600 dark:text-zinc-400">
              {t.minor} · {t.investigating} · <span className="text-brand">{t.details}</span>
            </p>
          </div>
          <span className="grid size-8 shrink-0 place-items-center text-zinc-500" title={t.dismiss}>
            <svg
              viewBox="0 0 16 16"
              className="size-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            >
              <path d="M4 4l8 8M12 4l-8 8"></path>
            </svg>
          </span>
        </div>
        <div className="h-24"></div>
        <div className="px-5 pb-5">
          <span className="flex h-11 items-center justify-center rounded-full bg-signal text-[0.95rem] font-medium text-white">
            {t.send}
          </span>
        </div>
      </div>
    </div>
  )
}
