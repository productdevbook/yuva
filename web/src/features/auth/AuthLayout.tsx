import { Trans } from "@lingui/react/macro"

import { YuvaMark } from "@/components/common"
import { LanguageMenu } from "@/components/common/LanguageMenu"
import { ThemeToggle } from "@/components/common/PageParts"
import { useVersion } from "@/lib/api"
import { cn } from "@/lib/utils"
import { PageHeader } from "@/components/shell/PageHeader"

export const authField = "h-9 rounded-md px-2.5"
export const authAlert = "rounded-md bg-bad-wash px-3 py-2.5 text-small text-bad"

const QUICK_START = "https://github.com/productdevbook/yuva/blob/main/docs/install.md"

export function AuthLayout({
  children,
  wide,
  below,
}: {
  children: React.ReactNode
  wide?: boolean
  below?: React.ReactNode
}) {
  const version = useVersion().data?.version
  return (
    <div className="flex min-h-svh flex-col border-t-2 border-brand bg-background" data-testid="auth-layout">
      <PageHeader
        lead={<YuvaMark className="size-5 shrink-0" />}
        title={
          <span className="flex items-center gap-2">
            Yuva
            {version && <span className="font-mono text-tiny font-normal text-muted-foreground">{version}</span>}
          </span>
        }
        actions={
          <>
            <LanguageMenu />
            <ThemeToggle />
          </>
        }
      />
      <main className="pb-page-end flex flex-1 flex-col px-4 pt-6 sm:pt-10">
        <div className={cn("mx-auto w-full", wide ? "max-w-180" : "max-w-110")}>{children}</div>
        {below && (
          <div
            className={cn(
              "mx-auto mt-8 flex w-full flex-col items-center gap-2 border-t border-hairline pt-5 text-center text-small text-muted-foreground",
              wide ? "max-w-180" : "max-w-110"
            )}
          >
            {below}
          </div>
        )}
      </main>
      <footer className="flex flex-wrap justify-center gap-x-4.5 gap-y-1.5 px-4 pt-5 pb-7 text-small text-muted-foreground">
        <span>
          <Trans>
            Self-hosting?{" "}
            <a
              href={QUICK_START}
              target="_blank"
              rel="noreferrer noopener"
              className="font-medium text-foreground underline decoration-input underline-offset-4 hover:decoration-foreground"
            >
              Read the quick start
            </a>
          </Trans>
        </span>
      </footer>
    </div>
  )
}

export function AuthHeading({
  icon,
  tone = "brand",
  title,
  children,
  titleTestId,
  className,
}: {
  icon?: React.ReactNode
  tone?: "brand" | "muted" | "success" | "danger"
  title: React.ReactNode
  children?: React.ReactNode
  titleTestId?: string
  className?: string
}) {
  return (
    <div className={cn("mb-6 flex flex-col items-start", className)}>
      {icon && (
        <span
          className={cn(
            "mb-3 [&_svg]:size-5",
            tone === "brand" && "text-brand",
            tone === "muted" && "text-muted2",
            tone === "success" && "text-ok",
            tone === "danger" && "text-bad"
          )}
        >
          {icon}
        </span>
      )}
      <h1 className="m-0 text-page text-balance break-words" data-testid={titleTestId}>
        {title}
      </h1>
      {children && <div className="mt-1.5 text-body text-pretty text-muted-foreground">{children}</div>}
    </div>
  )
}

export function AuthDivider({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-caption text-muted2">
      <span className="h-px flex-1 bg-border" />
      {children}
      <span className="h-px flex-1 bg-border" />
    </div>
  )
}
