# Settings forms

One design for every settings page in `panel/`: the shell (side menu and page bar) and the way a
setting is shown, changed, saved and refused.

## Shell

- **Side menu** pinned to the left edge on every settings page, 240px wide, full height, with a
  1px border on its right. Its groups (Inbox, Team, Connections, Workspace, …) keep the rule
  between them. It never moves between pages: only the content column has a maximum width
  (640px for setting pages, wider for lists), left-aligned next to the menu, never centred with it.
- **Page bar** under the top tabs, full width, 52px, 1px border below, sticky at the top while the
  page scrolls: the path on the left (`Settings / Members / Ayşe Demir`, every part but the last a
  link), the page's one action on the right when it has one. The path replaces the back link in the
  content.
- **Page header** in the content: optional avatar, the name (22px), one line under it (role and
  member since; never live state such as online). A rule under the header.
- **Sections**: a heading (Profile, Access, …), an optional one-sentence description, then rows.
  A rule between sections. Danger zone last, its heading red.
- Narrow screens keep today's behaviour: settings index list, page with a back button.

## Setting row (`SettingRow`)

A setting is read, not edited, on the page.

- Left: the name (medium) and under it one sentence saying what it does or who changes it. A row
  never loses its description.
- Right: the current value, then one button of a fixed width (128px) so every value and button
  ends on the same right edge. Buttons are quiet grey; only the danger button is red-toned.
- Verbs: `Edit` for text, `Change` for a choice, `Add` for an empty value or a new list item,
  `Remove`/`Approve`/`Resend` on list items, `Remove…` for danger (the ellipsis means it asks).
- Empty values are written out: `Not set`, `None`, `No limit`, in muted text, and the button
  becomes `Add`.
- A value the API does not let this user change has no button; the description says who changes
  it ("Ayşe changes this in her own account").
- A row that leads to a list or several settings is a link with a chevron and opens a sub-page.
- On/off settings are a switch and save on click. Lists (team members, inboxes, addresses) add and
  remove item by item, at once, when the API does it item by item; the section text says so.
- Narrow: the row stacks, name and value above, a full-width button below.

## Edit dialog (`EditDialog`)

- Opened by the row's button; shadcn `Dialog`, 440px, at most three fields. On narrow screens a
  bottom sheet.
- Title is the task ("Change the title"), one line under it, fields at full width with the label
  above and help below, a preview where the result is visible elsewhere (a signature line).
- Mark only optional fields (`Optional`); required ones are unmarked.
- Footer: two equal buttons, `Cancel` and `Save`. Enter saves, Esc cancels.
- Validation from the API's limits (lengths, ranges) on blur and on save, never while typing the
  first time; the error replaces the help text under the field, says how to fix it, and the
  dialog stays open with what was typed. A server error shows in the dialog the same way.
- After a save the dialog closes, the row shows the new value and flashes once. No toast.
- Danger actions use an alert dialog that says what will be lost and, where the API needs a choice
  (a removed member's personal mailboxes: hand over or delete), asks for it.

## Data

Every row is a field of the API (`openapi/openapi.yaml`): a value from the GET, a button only where
the PATCH/PUT/DELETE allows this caller to change it, limits from the schema. A person's own
preferences (notifications, signatures) are not shown on someone else's page.

## Reference pages

- **Member** (`/team/:memberId`): header (avatar, name, role · member since). Profile: Name and
  E-mail without buttons (the member changes them), Title with `Edit` (≤100). Access: Role with
  `Change` (agent, admin, owner; owner only grantable by an owner), Teams with `Change` (team
  membership), Assigned conversations as a link row to the inbox filtered by assignee. Sender
  addresses: the member's addresses; `Approve` only on an address waiting for approval. Danger:
  `Remove…` from the workspace, alert dialog with the personal mailbox choice; assigned
  conversations become unassigned.
- **Team** (`/teams/:teamId` or where the team page lives): General: Name `Edit` (≤64, unique),
  Description `Add`/`Edit` (≤500). Automatic assignment: Method `Change` (off, round robin, fewest
  open), Per-member limit `Edit` (1–500 or empty for no limit). Members and Inboxes as lists with
  `Remove` and a last `Add …` row opening a checkbox dialog. Danger: delete the team.

## Code

- New shared pieces in `panel/src/components`: `SettingRow`, `EditDialog`, `PageBar`; settings
  shell in `features/settings/SettingsPage.tsx`. `SettingsPart` becomes the section with rules.
- Stock shadcn parts only; never edit `src/components/ui`.
- Pages that edit several fields at once with `SaveForm` move to rows + dialogs where each field
  saves on its own in the API; a form whose fields must be saved together (SMTP account, SSO
  provider) stays one form inside a dialog.
