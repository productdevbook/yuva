# Settings forms

One design for every settings page in `panel/`: the shell (side menu and page bar) and the way a
setting is shown, changed, saved and refused. Settings are section cards, each with its own Save;
the earlier rows edited one at a time were replaced by this pattern.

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
  member since; never live state such as online).
- **Focal point** first: an attention card when something needs action (a sender not verified, a
  rule that failed), otherwise one readable sentence of what the thing does.
- Phone: the side menu becomes a menu at the top of the page (a bottom sheet when opened); a
  detail page has a back bar instead of the menu. Cards keep their order and take the full width.

## Section cards

- A card is one API record or one group of fields the API saves together: a title (15px), one
  sentence saying what it does, then the fields, visible and editable on the page. No dialog for
  editing a setting.
- Footer: grey band with the constraint or who changes it on the left and the card's own `Save`
  on the right. `Save` is muted until something changed, never disabled; after saving the footer
  says `Saved` in place. No toast. Ctrl+Enter saves the card the focus is in.
- One save pattern per page: inside cards that save with a button, choices are radios and
  checkboxes, not switches. A setting that the API changes on its own (on/off of one field) may
  be a switch that saves at once, in a card without a footer.
- Read-only facts sit in a plain card whose footer says who changes them ("Ayşe changes this in
  her own account"). A value the API does not let this caller change has no field.
- Lists (members, inboxes, addresses) are the card's own rows, divided edge to edge by thin lines,
  with `Remove`/`Approve`/`Resend` on the row and an `Add …` row at the end; they change item by
  item, at once, when the API does. Never a card inside a card. Search on lists over 8 items.
- A preview of what customers or teammates will see (a signature, a sender footer, the chat
  greeting) sits on a grey band under its fields, at the same width.
- Every field, list, box and bar in the column is the column's full width: one right edge.
- Compact: card padding 14/18px, 12px between cards, 13px text, 32px inputs, 28px footer buttons.
- Danger card last, red border; its confirmation is the only dialog. The dialog says what will be
  lost and asks for any choice the API needs (a removed member's personal mailboxes: hand over or
  delete).
- Validation from the API's limits on blur and on save, never while typing the first time; the
  error sits under the field and says how to fix it; what was typed stays. A server error shows in
  the card the same way. Only optional fields are marked (`Optional`).
- Leaving a page with unsaved changes asks first.

## Data

Every field is a field of the API (`openapi/openapi.yaml`): a value from the GET, an editable field
only where the PATCH/PUT/DELETE allows this caller to change it, limits from the schema. A
person's own preferences (notifications, signatures) are not shown on someone else's page.

## Reference pages

- **Member** (`/team/:memberId`): header (avatar, name, role · member since). Profile card: Name and
  E-mail read-only (the member changes them), Title (≤100). Access card: Role (agent, admin, owner;
  owner only grantable by an owner), Teams. Assigned conversations as a link to the inbox filtered
  by assignee. Sender addresses: the member's addresses as rows; `Approve` only on an address
  waiting for approval. Danger card: remove from the workspace (also in the bar's `…` menu), with
  the personal mailbox choice; assigned conversations become unassigned.
- **Team** (`/teams/:teamId`): General card: Name (≤64, unique), Description (≤500). Automatic
  assignment card: Method (off, round robin, fewest open), Per-member limit (1–500 or empty for no
  limit). Members and Inboxes as list cards with `Remove` and a last `Add …` row. Bar: name, member
  and inbox counts; `Add member`, `…` with `Delete team…`.

## Code

- One kit in `panel/src/components`, used by every settings page:
  - `SettingsCard.tsx`: `Card` (title, text, badge, icon, `tone`, `rows`, `preview`, `foot`; `bare`
    puts the children edge to edge for rows), `SaveCard` (the card with its footer, `Save`, `Saved`,
    Ctrl+Enter and the unsaved-changes guard through `useUnsaved`), `SaveButton`, `AttentionCard`,
    `DangerCard`, `CardRow`/`CardRows`/`CardHead`, `CardFoot`, `CardPreview` with `PreviewBox`,
    `CardSearch` and `SearchRows` (search from 9 rows), `CardStack`, `CardIntro`.
  - `SettingsBlocks.tsx`: `RadioList`, `CheckLine`, `CheckList`, `Segments`, `KeyValues`,
    `Optional`, `Dot`, `Lead`, `EditorRow` (an item edited inside a list), `RowButton`,
    `ConfirmButton`.
  - `ListCard.tsx`: a list of members or inboxes with `Remove` and an `Add …` picker.
- The settings shell is `features/settings/SettingsPage.tsx`; the fields are in
  `features/settings/inputs.tsx`.
- Stock shadcn parts only; never edit `src/components/ui`.
