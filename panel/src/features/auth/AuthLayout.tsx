import { useLingui } from "@lingui/react/macro"
import { SettingsIcon } from "lucide-react"

import { PreferenceItems } from "@/components/PreferenceItems"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

export function AuthLayout({
  title,
  description,
  footer,
  children,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  footer?: React.ReactNode
  children: React.ReactNode
}) {
  const { t } = useLingui()
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-sidebar p-4">
      <img src="/favicon.svg" alt="Yuva" className="size-10" />
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-lg font-semibold">
            <h1>{title}</h1>
          </CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </CardHeader>
        <CardContent>{children}</CardContent>
        {footer && <CardFooter className="flex-wrap justify-between gap-2">{footer}</CardFooter>}
      </Card>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={t`Theme and language`} />}>
          <SettingsIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" className="w-48">
          <PreferenceItems />
        </DropdownMenuContent>
      </DropdownMenu>
    </main>
  )
}
