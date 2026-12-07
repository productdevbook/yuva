# Settings forms

One design for every settings page in `panel/`: the shell (side menu and page bar) and the way a
setting is shown, changed, saved and refused.

## Shell

- **Side menu** pinned to the left edge on every settings page, 240px wide, full height, with a
  1px border on its right. Its groups (Inbox, Team, Connections, Workspace, …) keep the rule
  between them. It never moves between pages: only the content column has a maximum width
  (640px for setting pages, wider for lists), left-aligned next to the menu, never centred with it.
- **Page bar** under the top tabs, full width, 52px, 1px border below, sticky at the top while the
  page scrolls. It belongs to the page, as GitHub's bar under a pull request's tabs does:
  - left: the parent as a link (`Members /`), the page's own name in bold, and the page's state in
    one or two small badges (a member's role, a team's member and inbox counts, a channel's status);
  - right: the page's actions, the main one first (`New label` on the labels list, `Assigned
    conversations` on a member, `Add member` on a team), then a `…` menu with the rare and the
    dangerous ones (`Remove from workspace…`, `Delete team…`).
  Every settings page defines what its bar shows; a page with nothing to act on shows only the
  left side. The path replaces the back link in the content.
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

## Editing in place

No dialog for editing a setting. The row's button opens the editor in the row itself:

- The row grows: the name stays, under it the field(s) at the content width, help or error under
  the field, then `Save` (primary) and `Cancel`. Focus goes to the first field; Enter saves (Ctrl+Enter
  in a text area), Esc cancels. After a save the row closes, shows the new value and flashes once.
  No toast.
- A choice (role, assignment method) opens in place as a radio list with the same two buttons.
- A list's `Add …` row opens in place as a picker (search + checkboxes) with `Add` and `Cancel`.
- One row open at a time: opening another closes the open one when it has no changes; with
  changes, the open one stays and gets focus.
- Validation from the API's limits on blur and on save, never while typing the first time; the
  error replaces the help text and says how to fix it; what was typed stays. A server error shows
  in the row the same way.
- Only destructive actions (remove a member, delete a team, rotate a secret) use an alert dialog,
  which says what will be lost and asks for any choice the API needs (a removed member's personal
  mailboxes: hand over or delete).
- Mark only optional fields (`Optional`).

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
  `Remove…` from the workspace (also in the bar's `…` menu), alert dialog with the personal mailbox choice; assigned
  conversations become unassigned.
- **Team** (`/teams/:teamId` or where the team page lives): General: Name `Edit` (≤64, unique),
  Description `Add`/`Edit` (≤500). Automatic assignment: Method `Change` (off, round robin, fewest
  open), Per-member limit `Edit` (1–500 or empty for no limit). Members and Inboxes as lists with
  `Remove` and a last `Add …` row opening a picker in place. Bar: name, member and inbox counts; `Add member`, `…` with `Delete team…`.

## Code

- Shared pieces in `panel/src/components`: `SettingRow` (with its in-place editor), `PageBar`; settings
  shell in `features/settings/SettingsPage.tsx`. `SettingsPart` becomes the section with rules.
- Stock shadcn parts only; never edit `src/components/ui`.
- Pages that edit several fields at once with `SaveForm` move to rows edited in place where each
  field saves on its own in the API; a form whose fields must be saved together (SMTP account, SSO
  provider) opens in place as one block with one `Save`.
