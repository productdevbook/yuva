# Panel and site on Hamur

Status: the site is built with Hamur; the panel follows in its own change. The owner decided on 2026-12-17 that `panel/` and `site/` move to Hamur
(https://server.hamur.dev, `hamur` 0.3.3). The Go server, `web/`, `edge/` and the SDKs do not move:
`web/` is the old panel and is no longer shipped, so it is not ported.

## Rules for both

1. Nothing a visitor or member sees changes: same addresses, same markup meaning, same look, same strings.
2. Exact versions in `package.json`, every `@hamur/*` package at the version of `hamur`. Bun installs and builds;
   the lockfile is `bun.lock`.
3. Hamur's own pieces where it has them (file pages, layouts, `Link`, head, env, Tailwind module). No Vite, Astro or
   React Router left at the end, and no compatibility layer that imitates them.
4. Lingui stays, with the same catalogs. A small local module compiles `.po` files and the macros.
5. A fault in Hamur is worked around in one named place and written under "Hamur gaps" below with a reproduction.
6. oxfmt, oxlint and the root configs stay.

## Panel

- Client-rendered (`ssr: false`) and built with the `static` preset. No server of its own: the one Go binary serves
  it, as it does today.
- Every route of `src/app/routes.tsx`, `settingsRoutes.tsx` and the nested `<Routes>` becomes a file page. The gate and the
  shell are layouts. Every old address keeps its redirect, with its query.
- `react-router` goes; its hooks are replaced by Hamur's. The unsaved-changes guard, page views, navigation from
  a service worker message and scroll behaviour keep working.
- The service worker keeps its precache, offline shell, update notice and push, with the version from the build's files.
  Lazy catalogs stay out of the precache.
- Build output is `panel/dist` with the shell as `index.html`, so the binary can embed it. `api/internal/ui` caches hashed
  files for a year. Its content security policy is not loosened with `'unsafe-inline'` or `'unsafe-eval'` for scripts: an inline
  script the shell needs is allowed by its hash.
- In development the panel proxies the same paths to the server as `vite.config.ts` does.
- First load does not grow by more than 10% gzip against the Vite build for `/` and `/inbox`.

## Site

- Prerendered with the `static` preset; `site.yml` deploys `site/.output/public`.
- `.astro` files become React pages and components that ship no client script unless the Astro page did; interactive parts are islands.
- Every address of the Astro build exists with the same trailing-slash form, status, title, description, canonical, hreflang,
  Open Graph, JSON-LD and robots; so do `sitemap.xml`, `robots.txt`, `llms.txt`, `llms-full.txt`, RSS, `openapi.yaml`, the
  search index, the icons and images, `/r/*.json` and the template files. The set of indexable addresses does not change.
- Hamur's own modules do what they can: `@hamur/content` (guides and posts), `@hamur/seo` (robots and sitemap), `@hamur/icon`,
  `feed`, `useSeoMeta`. What they cannot do is listed under "Hamur gaps". Messages stay in Lingui.
- A page is one file under `site/src/pages/[[locale=locale]]/`.

## Accept

- Panel: its check passes; the built panel runs inside the Go binary; every route and redirect opens.
- Site: its check passes; a script compares the Astro and the Hamur output address by address and reports no difference
  that is not listed here.

## Hamur gaps

- site/ Two `alternate` links with the same `href` collapse into one, so `hreflang="en"` disappears next to `x-default`:
  `useHead({ link: [{ rel: "alternate", hreflang: "en", href: "https://example.com/" }, { rel: "alternate", hreflang: "x-default", href: "https://example.com/" }] })`
  writes only `x-default`. Worked around with a `key` per language in `site/src/shell/Base.tsx`.
- site/ `@hamur/image` finds imported images only under the default `app.buildAssetsDir`. With `buildAssetsDir: "/_site/"`,
  `getImage(a, { width: 390 })` of `import a from "./a.webp?meta"` fails `hamur generate` with HAMUR_E6004. The site keeps the
  default, so its hashed files moved from `/_site/` to `/_hamur/`.
- site/ Under `app.hydrate: "islands"`, `_not-found.tsx` and every layout still go into a client entry that no page loads (2.5 MB
  here, because they reach the catalogs): put a unique string in `src/pages/_not-found.tsx`, add one island, run
  `hamur generate`, and find the string in `.output/public/_hamur/*.js`. `site/scripts/prune.ts` deletes the unloaded chunks,
  and the page shell is a component (`site/src/shell/Document.tsx`), not a layout.
- site/ The CSS build rewrites `font-family: "Inter", system-ui, sans-serif` to `Inter, system-ui, -apple-system,
  BlinkMacSystemFont, Segoe UI, Roboto, Noto Sans, Ubuntu, Cantarell, Helvetica Neue, sans-serif`, which changes the fallback
  font. Worked around with the stack in a custom property in `site/src/styles/global.css`.
- site/ `hamur dev` ignores `dynamicParams = false`: with `entries = () => [{ id: "a" }]` in `p/[id].load.ts`, `/p/zzz` answers
  200. The pages with a `[slug]` call `notFound()` themselves; the locale has a param matcher (`site/src/params/locale.ts`).
- site/ `@hamur/content` runs no `markdown.remarkPlugins` or `rehypePlugins`: list a plugin that logs, add a collection, run
  `hamur generate`, and nothing is logged. The Markdown AST is changed in `content:file:afterParse` instead
  (`site/src/lib/markdown.ts`): links to repository files, `[!NOTE]` callouts, and curly quotes and dashes, for which Hamur has
  no option. The same hook keeps the Markdown source, which an entry does not have and the search index, `llms-full.txt`
  and descriptions read.
- site/ `markdown:highlight` gives the inside of `<code>` only, so Shiki's `class` and `style` on `<pre>` (both themes) are lost:
  `hooks: { "markdown:highlight": () => "<b>x</b>" }` writes `<pre><code class="language-ts"><b>x</b></code></pre>`. The same file
  replaces the whole `pre` node.
- site/ `hamur dev` does not watch a collection whose `cwd` is outside the app, here `../docs`. `site/modules/docs.ts` passes the
  files to `addWatchFile`. The hook is added there too: as a `hooks` key of the config it works, but `hamur typegen` warns
  HAMUR_W0195.
- site/ `prerenderRoutes("/og/blog/a.png")` is dropped without a message when a page pattern with `dynamicParams = false` also
  matches the path, although a server route answers it: `[[locale]]/blog/[slug].tsx` beside a handler for `/og/blog/**:path`. The
  locale's param matcher keeps the two apart.
- site/ `@hamur/og-image` is not used. It has one address form, `/_hamur/og/<page>.<v>.png`, and one file per page: two pages with the
  same props give `index.a9efa8b8.png` and `b.d82b1bd6.png`. The site shares `/og/<locale>.png` and `/og/blog/<post>.png` between
  4,898 pages, and the module needs Chrome in the build. `site/src/lib/graphics.ts` stays.
- site/ `seo.llms` and `content.llms` write a title, a description and lists of links. `llms.txt` also has a paragraph with the
  contract's version and `llms-full.txt` the endpoints of the contract, so `site/src/lib/llms.ts` stays.
- site/ `@hamur/seo`'s link checker reads only `<a href>`, not `src`, `srcset`, `llms.txt`, the search index or links to files of the
  repository, so `site/scripts/check-links.ts` stays.
- site/ Differences from the Astro output that are accepted: `404.html` (noindex) has no `og:locale:alternate`; the RSS `link` in the
  head is absolute; highlighted code under `/shadcn` has a `display: contents` wrapper; pages with a preview have
  `modulepreload` links; the form on `/ai/` is stopped by its script instead of an `onsubmit` attribute; Hamur's
  `data-hamur-*` attributes; without a contact address the contact page's button has an empty `data-mail`;
  `blog/rss.xml` also has `atom:link` and `lastBuildDate`; a placeholder such as `<member>` in a guide is shown as text, where it
  was an unknown element before; icons have their stroke on a `<g>`.
