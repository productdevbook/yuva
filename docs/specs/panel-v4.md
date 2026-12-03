# Panel v4 (M43)

Status: done, milestone M43 (M43.1–M43.8), released in `v0.6.0`. Builder: yuva-panel (`web/`).
Built from this file. The approved design is a set of interactive page drawings kept
outside the repository; every decision it encodes is written down here.

M41 gave every section a header, a section sidebar and one page layout. v4 keeps every route,
endpoint and shortcut and changes three things: one app sidebar replaces the 40px header and the
section sidebars (Linear's layout), lists and details share one set of row, header and property
components, and a phone gets its own one-column layout with a bottom tab bar.

## 1. Decisions

1. **Shared components first.** Every page is assembled from the components in §2, which live in
   `web/src/components/shell/` (shell, header, phone) and `web/src/components/common/` (lists,
   details, settings). A page never writes its own header, row, property row, group header, bulk
   bar, empty state or phone back bar. A need the components do not cover is added to the
   component, with a prop, not worked around on the page. Each component is built on the shadcn
   set already in `web/src/components/ui`; M41's mapping table still holds.
2. **Phone is a mode of the same components**, not separate pages. Each component in §2 says what
   it does at `phone:` (≤ 640px); a page does not branch on the width itself except to choose list
   or detail through `ListDetail`.
3. **Language.** Turkish uses the formal "siz" everywhere; English and German as now. Integer font
   sizes only (9–16, 18, 20, 24); every icon in one sidebar or menu is a different icon.
4. **Only confirmations are dialogs.** Adding or editing a record is a page or an inline form.
5. **Tailwind the Tailwind way.** Every size, colour and radius is a token in `web/src/index.css`
   `@theme` (type 11/12/13/15/24, control heights 28/32/36/44, sidebar 232, panel 300, semantic
   colours), used through named utilities and the standard spacing scale. No arbitrary values
   (`text-[10px]`, `h-[18px]`, `w-[300px]`) or raw colours in components or pages; a missing value
   becomes a token. Styling follows state through variants (`phone:`, `dark:`, `data-*`, `aria-*`,
   `group-*`), shared components expose `cva` variants, and pages pass props instead of
   overriding a component's look with `className` (layout placement only).
6. **Faithful to the drawings.** Each page matches its approved drawing in layout, header, rows,
   panels and spacing; a difference is either fixed or written down here as a decision.
7. **URLs stay.** Every route in `web/src/app/routes.tsx` keeps working; new places (§4) get new
   routes, old ones redirect where they move.

## 2. Components

### Shell (`components/shell/`)

- **`AppSidebar`**, 232px, the only navigation on a desktop:
  - Fixed top row: `WorkspaceMenu` (avatar letter + workspace name ▾, 13px medium) and two 28px
    icon buttons, Search (opens the palette) and New conversation.
  - Everything below scrolls as one list; nothing is pinned to the bottom.
  - Personal block without a header: My conversations (count), New (unassigned, count), People.
  - `SidebarSection`: 12px grey header, ▾ caret on hover, collapsible, the collapsed state
    remembered per member in `localStorage`.
    - Broadcasts: Broadcasts, Triggered, Designs, Subscribers and lists.
    - Customer-facing: Help center, Status, Feedback.
    - Workspace: Team mail, Analytics, Reports, Spam and trash.
    - Products: each product as a 14px coloured square and its name, ▾ revealing its views
      (Conversations, Analytics).
  - `SidebarItem`: 28px, 13px, a 16px muted icon, a plain count on the right, the active item a
    filled background (no bold), `aria-current="page"`, exactly one active.
  - Bottom row: one "?" help button (Shortcuts, Docs, What's new, Send feedback).
  - Entries follow permissions and the inbox filter exactly as the M41 pages menu does
    (`usePageGroups` is the source).
- **`WorkspaceMenu`**: the workspaces (switch, Create workspace), then Settings, Team, Imports,
  Theme, Sign out, and the Yuva mark with the version and What's new. The availability switch and
  the account entries move here from the avatar menu; the bell becomes the Mentions item.
- **`AppFrame`**: the app background with the main area as an inset panel (8px radius, 1px
  hairline). It replaces `Layout` and `Header`.
- **Phone (`phone:`)**:
  - `TabBar`, 56px at the bottom: My conversations (count), New (count), Team mail, People, More.
  - `MoreSheet`: More opens the whole `AppSidebar` as a full-screen sheet.
  - The sidebar is hidden; the panel is full width without inset.

### Header (`components/shell/`)

- **`PageHeader`**, 44px, on every page:
  - Left: `Breadcrumb` (13px medium, parent crumbs grey) or a title.
  - Right, in this order: `FilterButton` (shortcut F), `DisplayMenu`, page actions, the primary
    action (28px), an optional details-panel toggle.
  - Phone: the title ellipsises, the product crumb collapses to its colour square, buttons become
    icon-only and the primary action a 32px "+". With a breadcrumb deeper than one level the
    crumbs take their own row and the actions go under it.
- **`ProductCrumb`**: on product-owned pages (Analytics, Broadcasts, Designs, Help center,
  Status, Feedback) the first crumb "■ Ledger ▾" switches to the same page of another product.
  On inbox pages (My conversations, New, Team mail, People) the product is a Filter condition
  shown as a "■ Ledger ×" chip. There is never a global product scope.
- **`ViewTabs`**: a 40px row under the header with 24px pills ("All 7", "Archived 1"), never in
  the header. A page with a filter row puts them at its left. Phone: scrolls sideways.
- **`FilterChips`**: a 36px row of the active filters, shown only when one is set.
- **`DisplayMenu`** (Linear's Display): a popover with Grouping, Ordering, the shown properties as
  toggle chips and "Show empty groups", stored per page per member.
- **Search** is `⌘K` or `/`. A list may keep an `InlineSearch` icon that expands; on a phone it
  is 32px and expands on focus.

### Lists (`components/common/`)

- **`List`**: owns keyboard (j/k move, x selects, Enter opens), selection and focus
  (`use-row-focus`, `use-selection` as now).
- **`ListRow`**, 36px, 13px, single line. Slots left to right: checkbox (on hover or while any
  row is selected), status or type icon, grey identifier, title (500, ellipsis), grey inline
  secondary text, flexible space, `LabelChip`s (dot + text, 20px), meta (12px grey), an 18px
  avatar, a 12px grey right-aligned date.
  - Each slot has a phone priority: on a phone the row keeps the status icon, the title, one
    number and the date. `ListRow variant="two-line"` (mail) puts the sender on the first line
    and the subject under it.
- **`GroupHeader`**, 32px: a band slightly lighter than the panel, ▾ caret, icon or colour, name,
  grey count, a "+" at the right on hover.
- **`BulkBar`**: floating at the bottom while rows are selected ("3 selected · Assign · Label ·
  Close · ⋯ · ✕"), replacing `Selection` bars on each page.
- **`DataTable`**: the only list with column headers, for analytics and report tables. Phone:
  keeps the first column and one figure, the rest scroll inside the table, never the page.
- **`Empty`**: a centred 14px medium line, a 13px grey line, one button. No illustrations.

### Details (`components/common/`)

- **`DetailLayout`**: a main column (max 760px, centred) and an optional `PropertiesPanel`.
  Header: breadcrumb, ⋯, previous/next (k/j) through the list it was opened from (`ListPager`).
  Phone: one column, the panel stacks under the main column; a toggled details panel opens as a
  bottom `Sheet`.
- **`DetailTitle`**: 24px semibold, editable in place.
- **`PropertiesPanel`**, 300px with a hairline left border, made of `PropertySection`s (12px
  grey header with ▾) and `PropertyRow`s (32px: a 100px 12px grey label, then the value as a
  quiet button with an icon that opens a picker).
- **`Timeline`**: activity with 18px avatars and 12px grey text.
- **`ListDetail`**: a two-pane page (list left, detail right) on a desktop. On a phone it shows
  the list, or the detail full screen with a 44px `PhoneBackBar` ("‹ Inbox") when an item is
  open; the open item is in the URL, so the browser back button works. Used by My conversations,
  New, People, Spam and trash, Team, Settings, and Team mail (three levels on a phone: folders →
  list → message, the folders behind a button in the list header).

### Settings and forms (`components/common/`)

- **`SettingsShell`**: a full-screen mode with its own grouped left nav (13px) replacing the app
  sidebar, a "← Back" link and a centred 640px column. Phone: the nav is the list of a
  `ListDetail`.
- **`SettingsGroup`** and **`SettingsRow`**: a bordered rounded group of rows separated by
  hairlines; row title 13px medium, description 12px grey, control on the right. Phone: the
  control goes under the text when it is wider than 120px.
- **`FormPage`**: a form in the same centred 640px column, label above a 32px input, help under
  it, the buttons at the bottom.

### Tokens

- Type: base 13px, secondary 12px, tiny 11px, section 15px, page and detail title 24px; weights
  400 and 500, 600 only for the detail title.
- Neutrals: very low-contrast hairlines and 3–4 grey text levels; the accent only for the primary
  button, focus ring, selection and links.
- Buttons 28px, radius 6px; primary accent-filled; secondary hairline; ghost no border; icon
  buttons 28px squares. Pills and chips 22–24px, radius 6px. Status is an icon plus text, never
  colour alone. Tooltips show the shortcut. Motion: 120ms fades only.
- Light and dark are both defined in `index.css`; nothing on a page uses a raw colour.

## 3. Pages

Each page names its route and the components it is assembled from. "Exists" means the feature is
built and only moves into the components.

| Page | Route | Built from |
|---|---|---|
| My conversations | `/conversations`, chip `mine` | `ListDetail`, `ListRow`, `GroupHeader`, `BulkBar`; the M42 conversation page inside `DetailLayout` |
| New | `/conversations`, chip `unassigned` | `ListDetail`; preview on the right with Take, Assign, Spam; `BulkBar` "Distribute" |
| People | `/contacts`, `/contacts/:id` | `ListDetail`, `ListRow` (company, plan, last seen), `PropertiesPanel` |
| Team mail | `/mail/:box/:folder/:id` | `ListDetail` (three levels), `ListRow variant="two-line"` |
| Broadcasts | `/broadcasts`, `/broadcasts/:id` | `ViewTabs`, `List`, `DetailLayout` + `PropertiesPanel` |
| Triggered | `/broadcasts/triggered` | as Broadcasts |
| Designs | `/broadcasts/designs/:id` | the designer; on a phone only the scaled preview with the note that adding blocks and changing the layout is done on a desktop |
| Subscribers and lists | `/broadcasts/lists`, `/broadcasts/lists/:id` | `List`, `DetailLayout` |
| Help center | `/knowledge`, articles | `List`, the article editor in `DetailLayout` with the properties under the text on a phone |
| Status | `/status`, incidents, monitors | `List`, `DetailLayout`, `Timeline` |
| Feedback | `/feedback`, `/board` | `ViewTabs`, `List`, `DetailLayout` |
| Analytics | `/analytics/*` | `PageHeader` with `ProductCrumb`, figures, `DataTable` |
| Reports | `/reports/*` | figures, `DataTable` |
| Spam and trash | `/conversations`, chips `spam` and `trash` | `ListDetail`, `BulkBar` (Not spam, Restore, Delete forever), blocked and trusted senders |
| Team | `/team`, `/team/:memberId` | `ListDetail`, `PropertiesPanel` |
| Settings | `/settings/*` | `SettingsShell`, `SettingsGroup`, `SettingsRow`, `FormPage` |
| Imports | `/settings/migrations`, `/migrations/*` | `List`, `DetailLayout`, `FormPage` steps |

There is no Home page: the panel opens on New, and a workspace that only uses team mail opens on
`/mail`. The setup flows stay without the sidebar.

## 4. Steps

Each step is one session and one commit (or a few) and ends with the `web/` check from CLAUDE.md,
English, Turkish and German strings through Lingui, and screenshots at 1440 and 390, light and
dark, checked by `device-tester`.

- **M43.1 Components and shell.** §2 Shell and Header, `ListRow`, `GroupHeader`, `BulkBar`,
  `Empty`, `DetailLayout`, `PropertiesPanel`, `PropertyRow`, `ListDetail`, `PhoneBackBar`, the
  tokens. `AppFrame` replaces `Layout` and `Header` for every page at once; page bodies stay as
  they are. The phone tab bar and More sheet. `architecture.md` › Panel rewritten.
- **M43.2 My conversations, New, Spam and trash.**
- **M43.3 People and Team mail.**
- **M43.4 Broadcasts, Triggered, Designs, Subscribers and lists.**
- **M43.5 Help center, Status, Feedback.**
- **M43.6 Analytics and Reports** (`DataTable`).
- **M43.7 Team and Settings** (`SettingsShell`).
- **M43.8 Imports, clean-up:** Home is removed; the M41 components no page uses any more are removed.

## 5. Where the build differs from §1–§3

- Raw colours stay where they are data, not styling: product and label palettes, e-mail design
  defaults and colour-input placeholders, and inline CSS inside sandboxed iframes (e-mail and help
  previews), which Tailwind tokens do not reach.
- `text-code`, `text-chip` and `text-avatar` are em or container-relative sizes: they scale with
  rich and e-mail content and with the avatar box.
- Arbitrary selector variants (`data-[…]:`, `aria-[…]:`, `[&_…]:`) and `w-(--anchor-width)` stay:
  they are selectors or runtime variables set by base-ui, not design values.
- A few one-off `className` overrides on `Button` and `Input` stay where no variant fits: in-place
  title editors, the borderless composer and the conflict dialog's multi-line buttons.
- The command palette uses a full-width sheet on a phone, and the chat and mail threads check
  `(pointer: fine)` for autofocus; both are behaviour, not layout.
- Values off the scale were snapped to it; `text-page` is 24px.
- Turkish buttons use the short imperative ("Sil", "Seç"); sentences and questions use "siz".

Not part of it: new endpoints, the public pages, the widget and the SDKs.

Accept: every route that worked before M43 still opens; the sidebar shows exactly one active item;
no page defines its own header, list row, property row or back bar; on a 390px phone every page
is one column with the tab bar, two-pane pages go list → detail and back, and nothing scrolls
sideways; light and dark both pass.
