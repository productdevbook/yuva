# Fixes and proof (M48)

Milestone M48. Everything already shipped is correct, measured and proven on a running server. No new
product feature. Tags: [Exists] read in the code, [Change] different from today (with the reason),
[New] added here. Base: `v0.8.0`.

## 1. Decisions

1. [Change] The analytics load test fails on refused ingest, not only on `503`: today it passes its
   ingest section while the server refuses 99.96% of the events.
2. [Change] The CLA workflow keeps `pull_request_target`; the repository gets an Actions event policy that
   allows that event for `.github/workflows/cla.yml` only. Reason: since 2026-12-02 GitHub blocks
   the event by default in public repositories
   (https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/). The
   workflow checks out no code. `pull_request` cannot replace it: a fork's run has a read-only token.
3. [Change] One version, checked: every place that names the current release is compared with
   `openapi/openapi.yaml` `info.version` on every pull request, not only the files `release.yml` lists.
4. [Change] The panel budget is measured by a script in CI. Where the measured figure cannot meet the
   written one after the cheap fix, a new budget is recorded with its measurement. Reason: the written
   figures (10% over Vite; 700 KB uncompressed) were never enforced.
5. [New] A milestone's Accept line is reported as `pass`, `fail` or `not proven (needs <what>)`. Fakes and
   recorded answers count as `pass` only where the line itself names them.
6. [Exists] No contract, schema, permission, realtime event, webhook, audit or retention change. A
   failure found by verification is its own issue and pull request, contract first.
7. [Exists] `web/` is retired and gets no work.

## 2. Contract

[Exists] No new path, field or error code. The behaviour relied on:

- `POST /client/v1/analytics/{key}`: `202` accepted; `429` over 120 events a minute per property and
  shortened address (`limitAnalyticsPerAddress`, `api/internal/api/analytics_collect.go`); `503`
  `unavailable` "the server takes no more events right now; try again shortly" when the buffer is full.
- The visitor's address comes from `X-Forwarded-For` only from a trusted proxy and only when public;
  `100.64.0.0/10` is not public (`visitorIP`, same file).

## 3. Tables, jobs, events

[Exists] No migration, job or event. A query speed-up that needs an index gets a migration named
`analytics load indexes`.

## 4. Analytics load test (#253)

[Exists] `.github/workflows/analytics-load.yml` runs `TestAnalyticsLoad` nightly. It failed on every
scheduled run of 2026-12-14 to 2026-12-21. Ingest: `accepted 120 (2/s), 503 0, other 299880`. The load
generator drew addresses from `100.64.0.0/10` (`analytics_load_test.go`, `loadIngest`), so all of
them fell back to the peer address and shared one limit.

| Failing target (10M) | Target | Measured p50, 2026-12-18 to 21 |
|---|---|---|
| Overview, 12 months, rollups | 250 ms | 204, 279, 250, 257 ms |
| Funnel by device, 30 days, raw | 3.9 s | 3.97, 13.0, 4.51, 4.36 s |

- [Exists] Addresses come from `11.0.0.0/8` (public, never dialled; 65,536 /24s, about 5 events a
  minute each).
- [Exists] The ingest section fails with `ingest accepted %d of %d offered` under 99% accepted, with
  `ingest ran at %.0f events a second, under 3000` (accepted over the send duration), and with
  `stored %d of %d accepted events` under 99% of rows in `analytics_events`. The report prints `429`
  apart from other statuses. As built: the floor is 60% of the rate asked for
  (`YUVA_TEST_ANALYTICS_INGEST`), 3,000 at the default 5,000, and the generator offers exactly rate ×
  seconds events, catching up when a tick is late.
- [Exists] Both queries are made faster from their `EXPLAIN (ANALYZE, BUFFERS)` plans. The assertion in
  `funnel_db_test.go` (device lookup holds only the steps' visits) stays. As built, without an index or
  migration:
  - Every query transaction sets `plan_cache_mode = force_custom_plan`. A connection that repeated a
    statement could get a generic plan after five runs, which slowed both views.
  - The funnel by device reads the days' visits that are not desktop ones and keeps the steps' visits,
    instead of sending the database every step visit to join, and touches its map once a visit.
  - Today's part of an overview takes away only the visitors the fold holds visits of; it read every open
    visitor's rows a second time to find none.
- Targets stay. If a target is still missed by the median of three workflow runs after the work, it
  becomes that median × 1.3, and `docs/architecture.md` (Analytics) records target, measurement, date
  and runner size.
- If real ingest misses 5,000/s or the 384 MiB memory target on the runner, the same rule applies to
  that figure, and the measured rate is written in `docs/architecture.md`. [Exists] Three runs on
  2026-12-21 took 3,369, 4,799 and 4,952 events a second and at most 252 MiB, and met every query
  target. The median divided by 1.3 (3,691) would fail the slowest of the three, so the floor is 3,000.
- [Exists] Hosted runners differ by up to a factor of two: a fourth run, on a slow one, took 2,637 events a
  second and 3.02 s for the 10M funnel against 3 s. The workflow therefore runs the test on three runners,
  and at least two of them must meet every target.

## 5. CLA check (#254)

[Exists] 63 `pull_request_target` runs from 2026-12-09 ended `startup_failure` with no job;
`issue_comment` runs succeed.

- [Change] Repository Settings → Actions → Policies: allow `pull_request_target` for `cla.yml`. Owner or
  orchestrator; the file does not change.
- [New] `CONTRIBUTING.md` says the bot asks on open; commenting `recheck` asks again.
- Proof: a new pull request gets a completed run; a non-allowlisted author is asked and the signature
  lands on branch `cla-signatures`. Open pull requests are rechecked with `recheck`.

## 6. Versions (#256, #257, supported versions, site SDK)

Before this section `release.yml` checked only the contract, SDKs, manifests and chart. Stale then:

| Place | Says |
|---|---|
| `site/src/lib/routes.ts` `VERSION` (footer, docs badge, `softwareVersion`, release link) | 0.5.0 |
| `site/package.json` `useyuva` (shadcn previews) | 0.0.26 |
| `SECURITY.md` supported versions | 0.1.x |

- [Exists] `site/scripts/version.ts` writes the git-ignored `site/src/lib/version.gen.ts` from
  `info.version` before `dev`, `i18n` and `build`; `routes.ts` re-exports it. No hand-kept number.
  As built: `postinstall` runs it too, before `hamur typegen`, which loads `routes.ts`.
- [Exists] `site` depends on `file:../sdk/js`, built first, as the examples do; a pin to npm would name a
  version that is not published while the release pull request is open. The `site` CI filter and
  `site.yml` paths add `sdk/js/`.
  As built: the `site` job and the deploy job run `bun install --frozen-lockfile && bun run build` in
  `sdk/js` before the site; a local site install needs that build too.
- [Exists] Every install snippet in `README.md`, the chart README and
  `docs/{,tr,de}/{install,email,mobile,analytics-apps}.md` names `info.version` (they said 0.5.0 and 0.0.1).
- [Exists] `SECURITY.md`: "only the latest release gets security fixes", with no number.
- [Exists] `.github/scripts/version-check.sh [version]` (default `info.version`) checks the files
  `release.yml` lists, plus every `ghcr.io/productdevbook/yuva:X`, `charts/yuva --version X`,
  `VERSION=X`, `productdevbook:yuva:vX`, `productdevbook:yuva-analytics:vX` and Swift `exact: "X"` in `README.md`, `docs/` (not `docs/specs`) and
  `deploy/helm/yuva/README.md`. Failure: `<file>:<line>: version is <found>, expected <version>`, exit 1.
  Blog posts, `CHANGELOG.md` and the `sdk_version` example in `headless.md` are history or examples and
  are not checked. A CI job `versions` runs it on every pull request; `release.yml` calls it in place of
  its inline list. As built: in `server.json` every `version` and the download URL's tag are checked, not only the
  top-level one.

## 7. Operations on Kubernetes (#257)

[Exists] The chart brings no database; local attachments live on claim `<fullname>-attachments` (RWO, kept on uninstall).

[Exists] `docs/operations.md` has a "Kubernetes (Helm)" part after the Compose Upgrades, Backups and Restore,
in en, tr, de, for release name `yuva`:

| Task | Content |
|---|---|
| Upgrade | back up, `helm upgrade --version <v> -f values.yaml`, the `migrate` init container, `kubectl rollout status` |
| Rollback | `helm rollback` does not undo migrations: scale to 0, restore the backup taken before the upgrade, then roll back, which starts the server |
| Database backup | `pg_dump -Fc` from a temporary `postgres:18` pod that reads `YUVA_DATABASE_URL` from the Secret |
| Attachment backup | a temporary pod on the server pod's node mounting the claim read-only, `tar` streamed to the machine |
| Restore | scale to 0, `pg_restore` into an empty database, unpack the archive, scale back, `/readyz` |

With `storage.driver: s3` the attachment steps are replaced by the provider's versioning. The master key
is backed up apart from both.

As built:
- Not `--reuse-values`: it leaves out values a newer chart adds, which its templates then miss.
- The restore empties the database with `DROP SCHEMA public CASCADE`: a database owner without `CREATEDB` can
  do it, and no table of a newer version is left for the next migration to trip on.
- The dump is read with `kubectl exec` from a pod that sleeps; `kubectl run --rm` prints into the same output.
- The attachment pods run as 65532, the server's user, and skip `lost+found`.

[Exists] The CI `helm` job runs `deploy/helm/yuva/ci/backup-restore.sh` after install: create a marker row and
a marker file, back up, delete both, restore, check both and `/readyz`. The script holds the guide's
commands; a change to one changes the other. As built: the job installs into namespace `yuva`, as the guide
is written; the script uses its own kubeconfig of the kind cluster `yuva` for every command.

## 8. Panel first load (#255)

[Exists] `docs/specs/hamur-panel.md`: gzip of HTML, JS and CSS is 672,676 bytes for `/` (Vite 572,587) and
557,596 for `/inbox` (Vite 476,399), measured on Hamur 0.3.3. `new-panel.md` §6 and `one-inbox.md`
asked under 700 KB of JavaScript before compression. Nothing enforced either before this item.

- [Exists] `panel/test/firstLoad.ts`, script `bun run budget`: serves `panel/dist`, opens `/` and `/inbox`
  signed in with stubbed `/v1` answers, locale `en`, service worker blocked, in the installed Chrome
  through `playwright-core` (Apache-2.0, dev dependency). It sums what was loaded once the page
  heading, the chart and the lists show and nothing new has loaded for two seconds: gzip level 6 of HTML, JS and CSS, and JS bytes uncompressed with catalog chunks
  counted apart. A route that does not render fails. Limits sit in `panel/test/budget.json`; failure:
  `first load of <route>: <what> <n> bytes is over the budget of <limit>`.
- [Exists] The same script ran once on the last Vite build (the parent of `b8633250`) so both figures
  are measured one way.
- [Exists] First the known saving: the oxc minifier over the built files (25 KB on `/`, 13 KB on
  `/inbox`), in `panel/modules/dist.ts`, keeping the shell's CSP hash correct.
- [Exists] The limit is Vite × 1.10. Where still over, or where uncompressed JavaScript is over 700 KB, the limit
  is the measured figure + 3%, written in `hamur-panel.md`, `new-panel.md` and `one-inbox.md`.
- [Exists] The CI `panel` job runs it after the build. A later change that passes a limit loads the new code
  lazily; raising a limit is written with its measurement in the same pull request.

As built: both routes stay over Vite × 1.10 and over 700 KB, so all four limits are the measured figure + 3%
(table in `hamur-panel.md`). The sum waits for the finished page and two quiet seconds with an idle main thread (`panel/test/settled.ts`),
because the heading shows while lazy parts still load and Playwright's `networkidle` can fire before they are asked for. The minifier keeps file names,
so the page, its import map and the CSP hash do not change; the script serves the page with the script
policy of `api/internal/ui`, and a wrong hash fails as a page that does not render. `bun run budget <directory>`
measures another build.

## 9. Website theme switcher (#245)

[Exists] One theme switcher shows outside the footer on the landing page and guides, at every width.
`TopLinks.tsx` hides its copy with `max-md:hidden min-[1180px]:hidden`.

As built: not the `hidden md:max-[1180px]:inline-flex` first written here. `ThemeToggle` carries
`inline-flex`, which the built CSS orders after `hidden`, so a plain `hidden` passed to it does nothing
(under 768 a guide would show the header switcher beside the menu's one). Media variants override it.

| Width | Landing and guides |
|---|---|
| under 768 | inside the menu |
| 768 to 1179 | header |
| 1180 and more | right column |

The API reference and shadcn pages keep their header switcher from 768.
As built: they show it under 768 too (their `hidden` has the same cascade problem, and it is their
only one there), so it stays. The footer switcher on pages
with a full footer is at the other end of the page and stays. The report's failed font requests are
checked again on the deployed build and filed apart if they still happen.

## 10. SDK READMEs (#258)

[Exists] `sdk/swift/README.md` and `sdk/kotlin/README.md` said "Push stays with your app", which stopped
being true with `setPushToken`. Both now describe the two ways: (1) Yuva sends the push: APNs or FCM keys
on the app channel and `setPushToken`; (2) the host sends it from the `message.created` webhook when
`data.contact.online` is false. Snippets use the public API as it is. No SDK code changes.
As built: both also say to hand the token in at every launch and again after sign-out, because the SDKs
keep it in memory only and `signOut()` pauses registration until the next `setPushToken`.

## 11. Status lines (#259)

[Exists] `docs/roadmap.md`: M13.8 and M13.9 released in `v0.3.0`; M44, M45, M46 released in `v0.6.0`.
As built: M13.10, M29 to M42 name their release too, in place of "done on main".
[Exists] The `Status:` line of `docs/specs/` `new-panel`, `one-inbox`, `hamur`, `hamur-panel`,
`panel-redesign`, `conversation-designs`, `triggered-emails`, `app-updates`, and the M46 block in
`panel-api-broadcasts.md`, names the release found with `git tag --contains`.
[Exists] `docs/roadmap.md` has the M48 section with the Accept lines of §14.

As built: `hamur` and `hamur-panel` are in no tag, so they say `main`, after `v0.8.0`. The roadmap text
quoted in `conversation-designs.md` and `triggered-emails.md` names its release too.

## 12. Proof on a running server (#260, M47)

[Exists] M44 to M46 are released with no verification recorded, as is M47. The proof
runs on a server built from `main`, with Postgres and Mailpit (`deploy/compose.yaml`), in throwaway
workspaces that are deleted after. Mail goes to Mailpit only.

Callers for every permission line: owner, admin, agent with one inbox, API key with and without an inbox
limit, OAuth token, MCP, and a member of a second workspace (always `404 not_found`).

| Pass | Covers | Proven by |
|---|---|---|
| A: API and mail | the Accept of M44 (`one-inbox.md` §7), M45.7 to M45.28, M45's feed line, M46.1 to M46.8, M13.8, M13.9 | `/v1`, `/client/v1`, realtime socket, webhook receiver, Mailpit |
| B: browser | M45 and `new-panel.md` §6 for every step: capability list, keyboard, 390 px, light and dark, no console errors; panel parts of M44 and M46 | headless browser on every route of `routes.tsx` and `settingsRoutes.tsx`; WebP screenshots |
| C: app updates | the Accept of `app-updates.md` | API, then both sample apps on a simulator and an emulator |

Lines called out, because they guard permissions or people's mail:

- A second owner or admin approves a broadcast and that schedules it; the requester, API keys, OAuth
  tokens and MCP cannot answer; with the policy on nobody schedules alone.
- A 05:00–12:00 `Europe/Berlin` window with `per_day` 100 sends nothing outside it.
- A grant limited to inboxes sees nothing outside them over REST, realtime and MCP.
- A multilingual design reaches contacts in their own language.

Result: one table per pass (line, result, evidence: request and answer, message id or screenshot),
posted on #260 by the orchestrator. Each `fail` is an issue with steps, expected and got; it is fixed
with a test in its own pull request before M48 closes. Roadmap status lines then say "verified on
<date>". A clock change inside the window that cannot be produced on a real clock is cited from the
test that covers it.

## 13. Proof that needs accounts (#261, #8)

| Line | Needs | Without it |
|---|---|---|
| SPF, DKIM, DMARC pass on a hosted reply | hosted server, our sending domain, probe | not proven |
| Help center on a real domain over HTTPS | test domain | not proven |
| Slack message and thread reply | Slack app | not proven |
| Reply push with the sample apps closed | APNs key, FCM project, two phones | not proven |
| Zendesk Guide import as drafts with images | Zendesk account | not proven |
| One week of support only in Yuva (M7) | the team | M7 stays in progress |

Each proven line is recorded in `docs/roadmap.md` next to M29, M30, M32 or M7. Ticket data, addresses and
keys never enter the repository. These two items do not hold the rest of M48.

## 14. Accept

- Two consecutive runs of Analytics load succeed, with ingest accepting at least 99%.
- A new pull request gets a CLA status; a version left stale fails CI.
- The website and every install snippet name the released version; the guide's Kubernetes backup and
  restore pass in CI.
- The panel budget runs in CI and passes.
- Every line of §12 has a result and no `fail` is open.

## 15. Tests

| File | Covers |
|---|---|
| `api/internal/api/analytics_load_test.go` | §4 |
| `api/internal/analytics/funnel_db_test.go` | unchanged, must pass |
| `panel/test/firstLoad.ts` | §8 |
| `deploy/helm/yuva/ci/backup-restore.sh` | §7 |
| `.github/scripts/version-check.sh` | §6; shown to fail on a stale line before merge |

## 16. Docs

`operations.md`, `install.md`, `email.md`, `mobile.md` in en, tr, de; `README.md`, chart README,
`SECURITY.md`, `CONTRIBUTING.md`, SDK READMEs; `roadmap.md`, `architecture.md` and specs (English).

## 17. Left out

New features; anything in `web/`; the framework gaps listed in `hamur-panel.md` other than the budget;
bringing `CHANGELOG.md` back (release notes live on GitHub Releases); translating blog posts.
