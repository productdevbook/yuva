# Panel on Hamur

Status: built; the first load is over its budget (see "Hamur gaps"). The panel part of the move to Hamur
(https://server.hamur.dev, `hamur` 0.3.3), decided by the owner on 2026-12-17. `web/` is the old panel and is not ported.

## Panel

- Client-rendered (`ssr: false`) and built with the `static` preset. No server of its own: the one Go binary serves
  it, as it served the Vite build.
- Every route of `src/app/routes.tsx`, `settingsRoutes.tsx` and the nested `<Routes>` becomes a file page under `panel/app/pages`. The
  gate and the shell are layouts; setup and the new workspace page sit inside the gate and outside the shell. Every old address keeps
  its redirect, with its query. `RouteError` shows what a page throws and a page whose code does not load.
- `react-router` goes; its hooks are replaced by Hamur's. The unsaved-changes guard, page views, navigation from
  a service worker message and scroll behaviour keep working.
- The service worker keeps its precache, offline shell, update notice and push. It is Hamur's `app/sw.ts`, with the version from
  `#hamur/service-worker`; `@hamur/pwa` gives the update and install state (`usePwa`) and the push subscription (`subscribePush`), and the
  manifest is `app.manifest`. Lazy catalogs stay out of the precache.
- Build output is `panel/dist` with the shell as `index.html`, so the binary can embed it. `api/internal/ui` caches hashed
  files for a year. Its content security policy is not loosened with `'unsafe-inline'` or `'unsafe-eval'` for scripts: an inline
  script the shell needs is allowed by its hash.
- In development the panel proxies the same paths to the server as `vite.config.ts` did.
- `make build`, the panel stage of `deploy/Dockerfile` and the panel job in CI install and build with Bun (Hamur 0.3.3 needs 1.4.5).
- First load does not grow by more than 10% gzip against the Vite build for `/` and `/inbox`.

## Accept

- The panel check passes; the built panel runs inside the Go binary; every route and redirect opens.

## Hamur gaps

- panel/: `ssr: false` with the `static` preset asks for `<path>/_payload.json` on every client navigation and loads the whole
  document again when it is missing, which it is for every route with params. Reproduction: pages `/` and `/a/[id]`, no loader,
  a `Link` to `/a/1`, `hamur build`, serve with `200.html` as the fallback, click. Worked around in `panel/modules/navigation.ts`.
- panel/: under `ssr: false` the build still loads page modules on the server to write the shells. Reproduction: a page whose import runs
  `window.matchMedia("(min-width: 1px)")` at its top level fails with "window is not defined". `panel/modules/browser.ts`.
- panel/: a layout `share/[token].tsx` with `share/[token]/[[...view]].tsx` renders an empty `Outlet` at `/share/x`: the layout matches alone.
  An empty optional catch-all elsewhere is `[]`, not `undefined`. The share page has `index.tsx` and `[...view].tsx` instead.
- panel/: Bun's resolver ignores file name case. Reproduction: `mapping.ts` beside `Mapping.tsx` and `import "./mapping"` through the `@/`
  path of `tsconfig.json` fails with a missing `mapping.tsx`. No two files of the panel differ only in case.
- panel/: Hamur refuses `@/` imports (HAMUR_E1178) even when `tsconfig.json` maps them, and shadcn writes them. Reproduction:
  `"paths": { "@/*": ["./src/*"] }` and `import "@/a"`, `hamur build`. An import hook that answers them is enough: `panel/modules/alias.ts`.
- panel/: Bun's CSS parser refuses `@supports (content: counter(line) / '')`, which Tailwind emits for shadcn's styles. `panel/modules/css.ts`.
- panel/: no setting groups client chunks: Bun makes one chunk for each set of pages that share a module, so a shell behind a hundred
  lazy pages falls apart. `panel/modules/chunks.ts` makes every module outside the shell import it, which keeps the shell together: the
  first load of `/` is 81 files, against 156 without it and 85 from Vite. `build.minChunkSize: 32768` takes 2 KB more off.
- panel/: the one document of the `static` preset that answers every address (`200.html`) preloads the page of `/`. Reproduction: `ssr: false`,
  pages `/` and `/a`, `hamur build`, look for the chunk of `/` among the `modulepreload` links of `200.html`, open `/a`.
  `panel/modules/dist.ts` keeps the links of the entry, the root and the plugins only; that took about 30 KB off `/inbox`.
- panel/: the first load is over the budget. gzip of HTML, JS and CSS against the Vite build: `/` 672,676 against 572,587 bytes (+17.5%),
  `/inbox` 557,596 against 476,399 (+17.0%); the precache is 2.70 MB against 2.53 MB.
  Most of it is Hamur's browser runtime, about 65 KB more than React Router, which carries payloads,
  server components, loaders and form handling that a client-rendered panel does not use, and no switch leaves them out. The import map
  adds 6 KB to the document and Bun minifies less than Vite: running oxc's minifier over the same files would save 22 KB on `/` and 12 KB
  on `/inbox`. `app.routeDiscovery: "lazy"` saves 2 to 3 KB and costs a request before the first page, so it is off. Not worked around.
- panel/: the development proxy (`routeRules` with `proxy`) does not relay WebSocket upgrades. Reproduction: `"/v1/**": { proxy: ... }` and
  `new WebSocket("/v1/realtime")`. `panel/src/lib/realtime.ts` connects to the API's port in development. The API accepts only the origin
  of `YUVA_PUBLIC_URL`, as before: with `YUVA_PUBLIC_URL=http://localhost:5173` and the panel opened at that address it connects.
- panel/: `<Navigate>` takes no `state`, so redirects that carry state call `replace` in an effect.
- panel/: `precache()` of `#hamur/service-worker` takes no filter but a size, so it would also fetch every lazy catalog and the emoji data. It
  stores pages by address, so an address never visited does not open offline, though one document answers them all. Reproduction:
  `ssr: false`, `precache()` in `app/sw.ts`, open `/`, go offline, open `/a`. `panel/app/sw.ts` has its own listeners and
  `panel/modules/dist.ts` writes the list into the built worker, since `build.define` is closed by the time the chunks have names.
- panel/: `app:update` fires once for a document, so a member who closes the notice would not hear of the next deployment, and `usePwa`
  has no "closed". Reproduction: `app.update.pollInterval`, deploy twice with the tab open. `panel/src/lib/pwa.ts` registers the worker,
  asks for updates every hour and when the tab is shown, and keeps what was closed.
- panel/: `subscribePush` rejects with `InvalidStateError` when the browser has a subscription made with another VAPID key.
  `panel/src/lib/push.ts` ends that one and subscribes again.
- panel/: `Link` sets `aria-current="page"` on a link to the current page with no way to turn it off for the app. The bell gains it on
  `/notifications`. Not worked around.
- panel/: the head manager writes its `title` again after a redirect, so a title set through `document.title` is lost. Reproduction:
  `app.head.title: "A"`, set `document.title = "B"` in a layout's effect, open a page under it that renders `<Navigate>`. The shell and the share page use `useHead`.
- panel/: `hamur/test` runs the build's transforms on `app/` only, so `src/` keeps its Lingui macros and `import.meta.glob`, and
  `renderComponent` returns an empty string under `ssr: false`. `panel/test/source.ts` and the `ssr` line of `panel/hamur.config.ts`.
- panel/ Differences from the Vite build that are accepted: `/team/:id/x/y`, `/team/teams/x/y` and `/migrations/:id/x/y` go to `/` where they were blank; colours in the frame of an
  e-mail are written `oklch(.922 0 0)` instead of `oklch(92.2% 0 0)`.
