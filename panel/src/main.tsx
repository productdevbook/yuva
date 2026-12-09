import { I18nProvider } from "@lingui/react"
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { StrictMode, Suspense } from "react"
import { createRoot } from "react-dom/client"
import { createBrowserRouter, RouterProvider } from "react-router"

import "./index.css"
import { PageViews } from "@/app/PageViews"
import { RouteError } from "@/app/RouteError"
import { AppRoutes } from "@/app/routes"
import { SsoPrompt } from "@/app/SsoPrompt"
import { UnsavedGuard } from "@/app/UnsavedGuard"
import { UpdateNotice } from "@/app/UpdateNotice"
import { activate, i18n, initialLocale, setLocaleCookieDomain } from "@/i18n"
import { ApiError, versionQuery } from "@/lib/api"
import { lazy } from "@/lib/lazy"
import { startPwa } from "@/lib/pwa"
import { meKey } from "@/lib/session"
import { noteSsoRequired } from "@/lib/sso"
import { startTheme } from "@/lib/theme"
import { useToastsNeeded } from "@/lib/toast"

const Toasts = lazy(() => import("@/components/Toasts").then((m) => ({ default: m.Toasts })))

function ToastHost() {
  return useToastsNeeded() ? (
    <Suspense fallback={null}>
      <Toasts />
    </Suspense>
  ) : null
}

await activate(initialLocale())
startTheme()
startPwa()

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

queryClient
  .fetchQuery(versionQuery)
  .then((v) => setLocaleCookieDomain(v.locale_cookie_domain))
  .catch(() => setLocaleCookieDomain(undefined))

function Root() {
  return (
    <>
      <PageViews />
      <AppRoutes />
      <SsoPrompt />
      <UpdateNotice />
      <UnsavedGuard />
      <ToastHost />
    </>
  )
}

const router = createBrowserRouter([{ path: "*", element: <Root />, errorElement: <RouteError /> }])

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nProvider>
  </StrictMode>
)
