import { ErrorBoundary, Outlet, useHead } from "@hamur/adapter-react"
import { I18nProvider } from "@lingui/react"
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { Suspense } from "react"

import { PageViews } from "@/app/PageViews"
import { RouteError } from "@/app/RouteError"
import { SsoPrompt } from "@/app/SsoPrompt"
import { UnsavedGuard } from "@/app/UnsavedGuard"
import { UpdateNotice } from "@/app/UpdateNotice"
import { i18n, setLocaleCookieDomain } from "@/i18n"
import { ApiError, versionQuery } from "@/lib/api"
import { lazy } from "@/lib/lazy"
import { meKey } from "@/lib/session"
import { noteSsoRequired } from "@/lib/sso"
import { useDark } from "@/lib/theme"
import { useToastsNeeded } from "@/lib/toast"

const Toasts = lazy(() => import("@/components/Toasts").then((m) => ({ default: m.Toasts })))

function ToastHost() {
  return useToastsNeeded() ? (
    <Suspense fallback={null}>
      <Toasts />
    </Suspense>
  ) : null
}

function ThemeColor() {
  const content = useDark() ? "#151312" : "#faf8f6"
  useHead({
    meta: ["light", "dark"].map((scheme) => ({
      name: "theme-color",
      media: `(prefers-color-scheme: ${scheme})`,
      content,
    })),
  })
  return null
}

const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (err, query) => {
      noteSsoRequired(err)
      if (err instanceof ApiError && err.status === 401 && query.queryKey[0] !== meKey[0]) {
        queryClient.setQueryData(meKey, null)
      }
    },
  }),
  mutationCache: new MutationCache({ onError: noteSsoRequired }),
  defaultOptions: { queries: { retry: (count, err) => !(err instanceof ApiError) && count < 2 } },
})

export function readVersion() {
  queryClient
    .fetchQuery(versionQuery)
    .then((v) => setLocaleCookieDomain(v.locale_cookie_domain))
    .catch(() => setLocaleCookieDomain(undefined))
}

export function Root() {
  return (
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <ThemeColor />
        <ErrorBoundary fallback={RouteError}>
          <PageViews />
          <Suspense fallback={null}>
            <Outlet />
          </Suspense>
          <SsoPrompt />
          <UpdateNotice />
          <UnsavedGuard />
          <ToastHost />
        </ErrorBoundary>
      </QueryClientProvider>
    </I18nProvider>
  )
}
