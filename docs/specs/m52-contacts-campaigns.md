# Contacts, campaigns and reports (M52)

Status: planned, milestone M52. Builders: yuva-api (`openapi/`, `api/`, `sdk/go`, MCP, guides of its items),
yuva-panel (`panel/`). Each item below is one pull request; an API item lands before the panel item that uses
it. A guide changed in English is changed in `docs/tr/` and `docs/de/` in the same pull request.

Teams edit and tag people, take their data out, run recurring campaigns and see when conversations arrive,
without leaving Yuva.

Tags: [New], [Change] (with the reason), [Exists].

## 1. Rules for every part

- [Exists] Every query filters by `workspace_id`. Another workspace's id answers `404 not_found` with the
  object's message (`no such contact`, `no such broadcast`).
- [Exists] Scoped keys and tokens without a scope answer `403 insufficient_scope`, "the API key or token lacks
  the scope <scope>". A role that may not answers `403 forbidden`, "your role does not allow this".
- [Exists] Agents see and change only contacts visible to them; a hidden contact is `404` "no such contact".
- [Exists] CSV: every cell quoted, a leading `=`, `+`, `-`, `@`, tab or CR gets an apostrophe (`csvCell`), CRLF,
  `Cache-Control: no-store`, `Content-Disposition: attachment`, rows read by keyset pages, never held whole.
- [Exists] Exports are not MCP tools (architecture, MCP coverage). No open tracking, no journeys, no A/B tests.
- [New] No part adds a client API, widget or app SDK surface. Only `sdk/go` and the `schema.gen.ts` type
  files are regenerated. Tags, audiences and exports are team data and never reach a contact.
- [New] Panel strings are in all 47 panel languages. Every new screen and dialog has loading, empty and error
  states and works at 390 px, by keyboard, in light and dark.

## 2. Edit a person

- [Exists] `PATCH /v1/contacts/{id}` replaces `attributes` as a whole and validates contact custom fields
  (`400 field_invalid`, `field` = the key). `emails` replaces the list.
- [Exists] `ContactUpdate.set_attributes`: object, up to 50 keys. Each key is set; `null` removes it; keys not named
  stay. Applied under the contact's row lock, so a host app's write between a member's read and save is kept.
  Reason: a whole-object replace from the panel would drop attributes the host app wrote meanwhile.
  - With `attributes` in the same request: `400 validation_failed`, "send attributes or set_attributes, not both".
  - A key outside `^[A-Za-z0-9_.-]{1,64}$`: `400 validation_failed`, "set_attributes keys are letters, digits, _, . or -, at most 64".
  - A non-null value of a custom field must fit its type: `400 field_invalid` with `field`.
  - Result over 16 KiB: `400 validation_failed`, "attributes must be at most 16 KiB" [Exists message].
  - Triggers `attribute_changed` and `contact.updated` exactly as `attributes` does; `skip_triggers` applies.
  - As built: more than 50 keys is `400 validation_failed`, "set_attributes takes at most 50 keys". The key rule
    holds for `null` too, so a stored key with other characters is removed only by replacing `attributes`.
- [Exists] MCP `update_contact` takes `set_attributes`, and its description prefers it. Reason: same race.
- [Exists] Who: whoever has the contacts write rule (`contacts:write`; agents for visible contacts; an agent's
  e-mail change on a contact also in a hidden inbox stays `403 forbidden`, with its current message).
- [Exists] Panel, person page "About" and conversation "Person" section: every contact custom field is listed in
  field order, empty ones as "—", edited in place with `FieldInput` (text, number, date, select, checkbox),
  clearable; each save sends one key in `set_attributes`. Attributes without a definition stay read-only.
  States: saving (input disabled), error under that field (`field_invalid`: "This value does not fit the field.",
  other errors: their text), value reverts to the stored one on failure.
  - As built: a value is a button that opens the input. Text, number and date save on Enter or on leaving the input,
    select and checkbox on the choice; Escape cancels, Clear sends `null`.
- [Exists] Panel, Edit person dialog: lists the addresses with Remove on each and "Add an e-mail address"; an
  address can be corrected by removing and adding in one save. `email_taken` and the agent's `forbidden` show
  under the list.
  - As built: one address is added per save, at the end of the list. The API's `forbidden` text is English, so the
    panel shows its own translated one.

## 3. Export all contacts

- [Exists] `GET /v1/contacts/export` (`exportContacts`), `text/csv`, streamed, newest first. Parameters: those of
  `GET /v1/contacts` (`q`, `kind`, `has_open`, `inbox_id`, `product_inbox_id`, `attribute.<key>`, `blocked`,
  `undeliverable`, `tag_id`) and `id` (repeatable, at most 100: the selected people).
  No `sort`, `cursor` or `limit`. File `contacts-YYYY-MM-DD.csv`.
  - As built: the day is UTC. An `id` of another workspace or of no contact is left out, not an error. More than
    100 is `400 validation_failed`, "at most 100 id".
- [Exists] `blocked` and `undeliverable` (booleans) also on `GET /v1/contacts`, `/counts`, contact views and MCP
  `search_contacts`. Reason: filtering these two over the loaded rows only would make counts and an export
  "of all matching" wrong.
- [Exists] Columns: `id`, `name`, `emails` (space separated), `external_ids` (`<inbox name>:<id>`, `; ` separated),
  `inboxes`, `locale`, `blocked`, `created_at`, `last_seen_at`, `conversations`, `open_conversations`, `lists`
  (names; column absent without `lists:read`), `tags` (names, `; `), `field_<key>` per contact
  custom field in field order, `attr_<key>` per other attribute key in the set (sorted, at most 200), and
  `other_attributes` (JSON of the keys past 200). Times RFC 3339 UTC. Headers are stable English.
  `inboxes`, counts and `external_ids` cover only what the caller sees.
  - As built: `other_attributes` is always there and empty when nothing is left over, so the headers do not depend
    on the number of keys and a key written while the file streams is not lost. `inboxes` and `lists` are `; `
    separated, `lists` holds what `list_ids` does (subscribed and pending), and an attribute that is not text is JSON.
- [Exists] Who: owners, admins and API keys or grants not limited to inboxes (`requireManagerOrFullKey`), scope
  `contacts:read`. Agents and limited keys: `403 forbidden`. Errors as the list (`400 validation_failed` with
  `field`, `404` for an inbox). Personal-mailbox-only contacts follow the list's visibility rule.
- [Exists] Audit: `contacts.exported`, target type `contacts` (id = workspace), details `count`, `filters` (names of
  the parameters used, never their values), written when the last row is out.
- [Exists] Panel: People page bar "Export all matching" (hidden from agents), disabled while the request runs,
  toast on error; the selection bar's Export calls the same endpoint with `id`. `exportPeople.ts` is removed.
  The blocked and undeliverable checks use the API parameters and save into views.
  - As built: on narrow screens the action is in the page's "More actions" menu, and it is in the command menu. Duplicates
    and Companies do not offer it. With more than 100 people selected, Export is disabled and says why, as `id`
    takes at most 100.
- [Exists] Panel, People filters: every contact custom field can be filtered (select: its options; checkbox:
  Yes/No; others: an exact value), beside plan and country. Reason: the API and views filter any attribute. An
  invalid value shows the API's message under the input.
  - As built: a typed value applies on Enter or on leaving the input, a date at once. A custom field with the key
    `plan` or `country` takes the place of that filter. The API's message, in English, also replaces the list.

## 4. Data export for one person

- [Exists] `POST /v1/contacts/{id}/data-exports` `{include_internal_notes?: false, include_attachments?: true}` →
  `202 ContactDataExport`; `GET` the same path (newest first, not paged, at most 20);
  `GET .../{exportId}`; `GET .../{exportId}/download` (`application/zip`, workspace query parameter allowed, as
  analytics downloads); `DELETE .../{exportId}` → `204`.
- [Exists] `ContactDataExport`: `id`, `contact_id`, `status` (`queued`, `running`, `done`, `failed`),
  `include_internal_notes`, `include_attachments`, `size_bytes?`, `error?` (`too_large`, `internal`),
  `created_by?`, `created_at`, `finished_at?`, `expires_at`, `download_url?` (only `done`).
- [Exists] Errors: `404 not_found` "no such contact" / "no such export"; `409 export_not_ready` "the export has not
  finished"; `429 rate_limited` "this workspace already runs three exports; wait for one to finish" with
  `Retry-After: 30`. An expired or deleted export is `404`.
- [Exists] Who: owners, admins and unlimited keys or grants, scopes `contacts:read` and `conversations:read`; agents
  `403 forbidden`. Not in MCP.
- [Exists] ZIP: `manifest.json` (format version 1, created_at, what was left out and why, counts), `contact.json`
  (profile, typed name, addresses, external ids, attributes, tags, language, device info, blocked), `conversations/<id>.json`
  (subject, inbox, status, times, rating, feedback category and details, custom fields, start and latest page, split link, messages with time,
  direction, author kind, text, HTML, attachment names, redaction mark), `attachments/<message id>/<name>`,
  `participations.json` (messages this person wrote in others' conversations), `subscriptions.json`,
  `consent.json`, `suppressions.json`, `mailings.json` (broadcast name, sent, state, clicked, replied,
  unsubscribed; triggered enrollments), `discussions.json` (their posts and votes), `visits.json` (identified
  Analytics visits), `devices.json` (platform and dates, never tokens or sessions' secrets), and with
  `include_internal_notes` `notes.json` (contact notes and conversation notes).
- [Exists] Left out: other people's addresses and recipient lists (only this person's address is kept), members'
  e-mail addresses, raw e-mail sources, conversations in personal mailboxes (counted in the manifest; see
  decisions), redacted content (already gone). Spam and trashed conversations are included: they are held.
- [Exists] Table `contact_data_exports` (`workspace_id`, `id`, `contact_id` FK set null, flags, status, size,
  storage key, error, created_by, times, `expires_at`). Job `contact_data_export` (unique by args, 3 attempts,
  1 h timeout), file written to a temp file, capped at 2 GiB (`too_large`), stored under
  `contact-exports/<workspace>/<id>.zip`. Kept 7 days; the retention job deletes row and file. Deleting the
  contact, or someone else who wrote in one of their conversations, redacting one of their messages,
  deleting one of their conversations for good, merging it away (source) or deleting the workspace
  deletes its exports and files.
- [Exists] Audit: `contact.data_export_created` (details `include_internal_notes`), `contact.data_downloaded` on each
  download. No realtime event or webhook; the panel polls every 3 s while queued or running.
- [Exists] Panel, person page action "Export data" (hidden from agents): dialog with the two checkboxes; states:
  none, preparing (spinner, "You can close this; the file stays for 7 days"), ready (Download, size, expiry
  date, Delete), failed (`too_large`: "The files are too large. Export without attachments.", with that button),
  `429` shown in the dialog.
  - As built (#340): the action is in the page's "More actions" menu and in the command menu. The dialog lists the
    contact's exports, newest first, above the checkboxes; a failed one shows only while it is the newest. While one
    is prepared the checkboxes and "Export" are hidden, and Delete drops it. The retry keeps the choice about internal
    notes. An export too large without attachments says "The file is too large." and has no retry. The poll reads the
    list, and runs only while the dialog is open.
- [Exists] architecture, "Contact deletion and export through the API": adds this archive. Reason: the text
  promises export for access requests.
- As built (#339):
  - `contact_id` is set to null instead of cascading: a cascade from a path that does not know of exports would
    lose the storage key and leave the file. The retention job deletes rows without a contact.
  - Redaction and deleting a conversation for good also delete the exports of everyone else who wrote in it, since
    `participations.json` holds their messages. Moving to the trash deletes nothing.
  - Forwards to other people and drafts are left out too; the manifest counts the forwards. Message text is copied as
    written, so an address quoted inside it stays.
  - The job runs on the import queue, not the default one, so a long export does not hold up mail.

## 5. Tags on people

- [Exists] Workspace-wide contact tags, separate from conversation labels (labels describe one conversation and
  drive SLA and routing; merging the two would change both).
- [Exists] `ContactTag` `{id, name (1-64, unique ignoring case), color (#rrggbb, default #6b7280), created_at}`.
  `GET /v1/contact-tags` (`contacts:read`, all members), `POST`, `PATCH /v1/contact-tags/{id}`, `DELETE`
  (owners, admins and keys with `contacts:write`; agents `403 forbidden`). At most 200 per workspace.
- [Exists] Errors: `409 tag_taken` "another tag has this name"; `409 limit_reached` "a workspace has at most 200
  tags"; `404 not_found` "no such tag".
- [Exists] `Contact.tag_ids` (always present, webhooks and events included). `ContactCreate`/`ContactUpdate.tag_ids`
  replaces them; an unknown id is `400 validation_failed` "tag_ids names a tag that does not exist"; over 20 is
  `400 validation_failed` "a contact has at most 20 tags".
- [Exists] `POST /v1/contacts/tags` `{contact_ids (1-100), add?: [], remove?: []}` → `{changed, failed: [{contact_id,
  code, detail}]}`; per contact its own transaction; a hidden or foreign contact is `not_found`, one that would
  pass 20 is `limit_reached`. Both lists empty or sharing an id: `400 validation_failed`. Scope `contacts:write`;
  agents for visible contacts. Idempotency-Key as usual.
  - As built: `add` takes at most 20 tags and `remove` 200. The details are "add or remove must name a tag", "add and
    remove name the same tag" and "add names a tag that does not exist" (or "remove names …"). A contact over 20 after
    a merge can still lose tags. A tag deleted while the request runs puts the contacts left in `failed` with
    `validation_failed`.
- [Exists] `tag_id` (repeatable, at most 10, all must match) on the contacts list, counts, export, contact views and
  MCP `search_contacts`. MCP: `list_contact_tags`, `tag_contacts`; `create_contact`/`update_contact` take `tag_ids`.
  - As built: more than 10 is `400 validation_failed`, "at most 10 tag_id"; a tag that does not exist matches nobody. A
    view keeps several separated by commas and refuses an unknown one with "no such tag". The MCP argument is `tag_ids`.
- [Exists] Events: `contact.updated` for each contact whose tags changed (realtime and webhook). Deleting a tag
  removes assignments without events, drops it from saved views (as labels) and leaves audience rules and
  automation actions naming it to report it (below). Creating and deleting a tag is audited
  (`contact_tag.created`, `contact_tag.deleted`, detail `name`; target type `contact_tag`).
  - As built: a view of several tags loses only the deleted one. Webhooks have their own contact schema
    (`WebhookContact`), which got `tag_ids` too.
- [Exists] Merge keeps the union of both sets (the 20 limit applies to writes only). Contact deletion cascades.
  - As built: a visitor's tags also move when an identity token merges them into a known contact.
- [Exists] Tables `contact_tags`, `contact_tag_assignments` (PK `workspace_id, contact_id, tag_id`, index by tag),
  both FK cascade.
- [Exists] Automation actions `add_contact_tags`, `remove_contact_tags` (`tag_ids`, 1-20) on the conversation's
  contact, for workspace and inbox rules and shared mail filters, not personal mailbox filters
  (`400 validation_failed`, as other actions they do not take). The two share no id. A deleted tag fails the
  run with `tag_gone` "a tag the rule adds or removes was deleted"; passing 20 tags fails it with
  `limit_reached`; no change is `unchanged`. Saving a rule with an unknown tag is `400 validation_failed`.
  Rule writes queue no rules [Exists].
  - As built (#345): the tags change after the note and reply and before the conversation; `contact.updated` is sent. The
    preview takes the rule's `actions` (optional, checked as on save), and each match lists them as `applied` or
    `unchanged`; it had returned ids only, so there was nowhere to show an action. What makes a run fail is not tried.
- [Exists] CSV contact and list imports take a `tags` column (names, `;` separated): tags are added to new and
  existing contacts, never removed; unknown names are counted in `counts.unknown_tags` and ignored.
  - As built (#345): the column's `field` is `tags`, guessed from the header `tags`. Names match ignoring case.
    `unknown_tags` counts different names, not rows, at most 10,000, at validation and again with the last rows, so tags
    created in between count. A contact gets tags in the cell's order until it has 20; the rest are left out and the row is
    not refused. The panel offers the column as "People tags" and keeps a rule's tag actions when the rule is
    edited; the rule builder picks them (#349).
- [Exists] Panel: tag chips on the person page and conversation "Person" section with an add/remove picker; People
  selection bar "Add tag" and "Remove tag" (result toast "N changed, M failed"); a Tags group in the People
  filter and a column in the table; Settings › People tags (list, create, rename, colour, delete with a confirmation
  saying that views drop the tag and that audiences and rules naming it stop working); owners and admins only.
  The contact and list import screens offer "Tags" in the column mapping and show the unknown tag count. States: no tags yet (with
  "New tag" for those who may), loading, error.
  - As built (#346): the panel says "People tags" throughout, as labels are tags too in many languages. The `$` key opens the picker on
    the person page and in a conversation. The filter asks for everyone with all picked tags, at most 10, as `tag_id` does. "Remove tag"
    offers only tags somebody selected carries, and both skip people who need no change.

## 6. Audiences by date, activity, clicks and tags

- [Exists] `BroadcastAudience` is `list_ids`, up to 10 attribute `conditions`, `locales`; matching is the SQL
  function `broadcast_audience_matches`, shared with triggered e-mails.
- [Exists] `BroadcastConditionOp` gains `before`, `after` (`value` `YYYY-MM-DD`), `in_last_days`, `not_in_last_days`
  (`value` 1-3650). They read the attribute as a date (`YYYY-MM-DD` or RFC 3339); a missing or unreadable value
  matches none of them. A bad value: `400 validation_failed`, "<field>: <op> needs a date as YYYY-MM-DD" or
  "<field>: <op> needs a number of days from 1 to 3650".
  - As built: `before` and `after` leave out the named day. `in_last_days` N keeps today and the N days before it,
    `not_in_last_days` every other readable date, later ones too. An `attribute_changed` trigger takes these ops as well,
    checked at the write only. The new function is `broadcast_audience_matches_at`.
- [Exists] `BroadcastAudience.rules`: up to 10, all must match, beside `conditions`. A separate array, so
  `BroadcastCondition.attribute` stays required for current clients.
  - `{type: first_seen|last_active, op: before|after|in_last_days|not_in_last_days, value}`: `contacts.created_at`
    and `contacts.last_active_at` (null counts as `created_at`, as the list's sort).
  - `{type: clicked, op: clicked|not_clicked, broadcast_id}`: `clicked`: a delivery of that broadcast has
    `clicked_at`. `not_clicked`: was sent it (`sent` or later) and has no click.
  - `{type: tag, op: has|has_not, tag_ids (1-10)}`: `has` any of them, `has_not` none.
  Days are whole days in the broadcast's time zone, measured when the audience is taken (a preview: now; a
  triggered e-mail: the contact's due time).
  - As built: `not_clicked` needs `sent_at`. An audience taken across midnight keeps the day of its first page. Activity
    after a late processed due time still counts as within the last days.
- [Exists] Errors on write: `400 validation_failed` "audience.rules holds at most 10 rules", "audience.rules: type
  must be first_seen, last_active, clicked or tag", "audience.rules: <type> does not take <op>";
  `400 click_rule_invalid` "a click rule needs a broadcast of this inbox that was sent with click tracking"
  (unknown, foreign, other inbox, draft, scheduled, no tracking); unknown tag as in section 5.
  - As built: `400 validation_failed` "audience.rules: tag_ids must name 1 to 10 tags" and "audience.rules names a tag that
    does not exist".
- [Exists] Review key `audience_rules`, `blocking` when a rule's broadcast was deleted, its tag deleted, or
  its broadcast finished more than 400 days ago (deliveries are purged then, so the rule would silently match
  nobody). Scheduling and resuming answer the usual review refusal; a send already scheduled when the source
  disappears pauses with `state_detail` naming the rule, never sends to a wider audience.
  - As built: finished, not started, since deliveries are purged by finish and a send may take a year. The item is
    listed only when the audience has rules. The pause has its own `pause_reason` `audience_rules`; a live triggered
    e-mail pauses the same way and its contacts keep waiting. A one-off's audience cannot change while paused, so the
    refusal says to cancel, duplicate and change the rule in the copy. The panel names the rule next to Resume and says
    where to change it: in the copy, or for a triggered e-mail under Edit. A tag rule counts as broken when any of its tags is
    gone.
- [Exists] Counts: rule misses add to the existing `excluded.filtered` and triggered `not_matching`. Consent,
  suppression, opt-out and blocked checks are unchanged. SQL function `broadcast_rules_match`; indexes on
  `broadcast_deliveries (workspace_id, broadcast_id, contact_id)` [Exists].
- [Exists] Saved audiences: `GET/POST /v1/broadcast-audiences?inbox_id=`, `GET/PATCH/DELETE .../{id}`:
  `{id, inbox_id, name (1-100, unique per inbox), audience, created_at, updated_at}`. Scopes `broadcasts:read` /
  `broadcasts:write`; owners, admins and keys as broadcasts; `YUVA_BROADCASTS=off`: writes `403
  broadcasts_disabled`. At most 100 per inbox: `409 limit_reached` "an inbox has at most 100 saved audiences";
  `409 audience_taken` "another saved audience of this inbox has this name"; `404` "no such audience".
  Validated as a broadcast's audience. Picking one copies it into the draft; editing or deleting it later changes
  no broadcast. Table `broadcast_audiences`, FK to inbox, cascade. No events. MCP `list_broadcast_audiences`;
  `create_broadcast` and `update_broadcast` accept `rules` [Exists].
  - As built: the first tool is named `create_broadcast_draft`; `create_triggered_email` takes `rules` too.
  - As built: agents get `403 forbidden` for reading too, though they read the broadcasts of their inboxes. Names are unique
    ignoring case. The list has no pages. A list, tag or broadcast deleted later stays in the saved audience, and a
    broadcast refuses the copy until it is taken out; renaming does not check the audience again.
- [Exists] Panel, audience fields: condition ops for dates with a date or "days" input; "Activity" rows (First seen,
  Last active, Clicked a broadcast, Tag) with pickers; the broadcast picker lists sent broadcasts of the inbox
  with click tracking (empty state says why none); "Use a saved audience" and "Save this audience"; the review
  and draft show the rule problem with a link to the row. Automation builder gets the two tag actions.
  - As built (#349): the rows are under "Activity rules", and the tag row says "People tags". The broadcast picker also
    leaves out broadcasts finished more than 400 days ago. While a condition or rule is incomplete, reviewing,
    signing off, resuming and saving the audience are blocked with the reason. A saved audience with lists cannot be used in
    an e-mail that goes to no list. Copying a saved audience drops
    lists that were deleted; a deleted tag or broadcast shows on its row. A rule with a deleted tag is named above the
    fields, and "Remove deleted tags" on its row takes the tag out; until then the audience is not saved and reviewing,
    resuming and saving it as an audience are blocked. The name of a deleted tag is not kept, so it reads "Unknown". The tag actions are not offered in the filter of a
    personal mailbox.

## 7. Duplicate a broadcast

- [Exists] `POST /v1/broadcasts/{id}/duplicate` `{name?}` → `201 Broadcast` draft, any state and both kinds.
  Scope `broadcasts:write`; as creating: owners, admins, keys; agents `403 forbidden`; foreign `404 no such
  broadcast`; `403 broadcasts_disabled`; `409 limit_reached` in approval mode; Idempotency-Key.
  - As built: `409 too_many_triggered` is not checked here, only when the copy starts: a draft is not live.
- [Exists] Copied: `kind`, `trigger`, `inbox_id`, `channel_id`, subject, preheader, translations, audience with
  rules, pace, time zone, send window, `click_tracking`, `utm`, `goal_id` (if the caller can read it).
  `utm_campaign` is derived from the new name unless the source's was set by hand. Name: `name`, else
  "<source> (copy)" cut to 200.
  - As built: "set by hand" means it differs from the campaign the source's current name gives, as nothing records
    who set it; a source renamed after creation therefore keeps its campaign in the copy.
- [Exists] Design: the copy gets its own new design made from the source's frozen document, else from its design;
  neither: none. So editing the new newsletter changes no other draft.
- [Change] A paused triggered e-mail gives its design as saved, not the frozen document. Reason: its design and
  subject can change while paused and resuming freezes the design again, so the frozen document is outdated.
- [Exists] Not copied: schedule, sign-off, activity and comments, deliveries, clicks, enrollments, service
  confirmation, backfill days (0), changelog entry, states and counts.
- [Exists] A channel that can no longer send, a list that is gone or became a status list, and a goal are left out;
  a trigger's missing list is kept in `trigger` and the review's `trigger` key is `blocking`.
  - As built: a `marketing` copy can end up without lists (`audience_nonempty` blocks), so `PATCH` answers
    `400 basis_lists` only when it sends `audience` or `trigger`; before, any change of such a draft was refused.
- [Exists] MCP `duplicate_broadcast`. No audit (creating is not audited) and no new event.
- [Exists] Panel: "Duplicate" in the list row menu and the detail page actions (broadcast and triggered), opens the
  new draft; error toast.
  - As built: also on a draft's page and while a triggered e-mail is edited, where pending changes are saved before the
    copy is made. Shift+D copies the open one, or the row under the cursor in a list. Hidden from agents and where
    broadcasts are off, as "New broadcast" is.

## 8. Recipients as CSV

- [Exists] `GET /v1/broadcasts/{id}/deliveries/export` (`exportBroadcastDeliveries`) with `state`, `q`, `replied`, `locale` as the list. Scopes
  `broadcasts:read` and `contacts:read`; owners, admins and keys not limited to inboxes (§15); agents and limited keys
  `403 forbidden`. `broadcast-recipients-<date>.csv`, the day in UTC.
- [Exists] Columns: `email`, `name`, `list`, `language`, `state`, `skip_reason`, `error`, `sent_at`, `bounced_at`,
  `complained_at`, `unsubscribed_at`, `replied_at`, and `clicked_at` only when the broadcast had click tracking.
  Triggered e-mails export the deliveries still kept (400 days). A draft: header only.
  - As built: `clicked_at` is there while click tracking is on or once a click was recorded, since a paused
    triggered e-mail may turn tracking off after clicks came in. `list` is empty when the list was deleted.
- [Exists] Audit `broadcast.recipients_exported`, target `broadcast`, details `count`, `filters` (names), written when
  the last row is out.
- [Exists] Panel: "Download CSV" above Recipients on the broadcast and triggered pages, with the current filters;
  disabled while the request runs, toast on error.
  - As built: on a triggered e-mail it is in the "Sent" tab, which holds its recipients.

## 9. Busiest hours

- [Exists] Rollups are per UTC quarter hour with inbox, channel, team, member, label and origin, so any zone's
  local hour is exact. `first_reply` is bucketed at the time of the reply.
- [Exists] `GET /v1/reports/hours` (`getReportHours`): `from`, `to`, `timezone`, `inbox_id`, `product_inbox_id`,
  `channel_kind`, `label_id`, `team_id`, `member_id`, `origin`, validated and permitted exactly as
  `GET /v1/reports` (scope `reports:read`; agents only their inboxes; same errors). Response
  `{from, to, timezone, built_until?, opened, cells: [{weekday (1=Monday..7), hour (0-23), opened,
  first_replies, first_reply_median_seconds?}]}`, always 168 cells. `opened` is the sum of the cells and equals
  `totals.opened` of the same report. A repeated local hour (DST) adds into one cell; a skipped one gets none.
  - As built: `member_id` keeps `opened` by the assignee and `first_replies` by who sent the reply, as in
    `GET /v1/reports`.
- [Exists] First reply by arrival: a second stored metric `first_reply_asked`, bucketed at the first contact
  message (not at the reply). Reason: staffing needs "how long did those who wrote at this hour wait". It
  appears nowhere in `/v1/reports`. A reply lands in the cell with the nightly rebuild (31 days back). A job
  `report_arrival_backfill` adds only this metric, day by day, for conversations still held; other rollups are
  not rebuilt. Periods retention already removed have counts but no median.
  - As built: replies on the same UTC day land with the next run, a few minutes later; only replies on a later day wait
    for the nightly rebuild, and one sent more than 31 days after the message is never counted. The job goes from the
    newest day back, driven by `report_rollup_state.arrival_from` (null when done), and `report_rollup` queues it
    while that is set, so no query lists workspaces.
- [Exists] `GET /v1/reports/hours/export`: CSV `weekday` (monday…), `hour`, `opened`, `first_replies`,
  `first_reply_median_seconds`; 168 rows. MCP `get_busiest_hours`. Not audited (as report exports).
  - As built: the file is `report-hours-<from>-<to>.csv`. The MCP tool takes the filters `get_report` takes, so no
    `product_inbox_id`.
- [Exists] Panel, Reports › Support: card "When conversations arrive" under the charts, the page's period and
  filters: 7 rows (starting at the report week start) by 24 hour columns, switch Conversations / First reply,
  one colour ramp with a legend, each cell's value as tooltip and accessible label, horizontal scroll on phones,
  "Download CSV". States: loading skeleton, "No conversations in this period", error.
  - As built: First reply without a measured reply while conversations were opened says "Nothing was measured in this
    period.". A First reply cell also names the conversations behind its median. The grid is one tab stop with arrow
    keys, and the footer repeats the picked cell's value, since a phone has no tooltip. A period without any activity
    keeps the page's own empty state instead of the card.

## 10. Jobs, events, retention in one place

| What | Change |
|---|---|
| Jobs | `contact_data_export`, its expiry in the retention job, `report_arrival_backfill` |
| Realtime and webhooks | [Exists] `contact.updated` carries `tag_ids`; no new types |
| Audit | `contacts.exported`, `contact.data_export_created`, `contact.data_downloaded`, `contact_tag.created`, `contact_tag.deleted`, `broadcast.recipients_exported` |
| Retention | data exports 7 days; delivery-based rules stop at 400 days |
| Migrations | contact data exports; contact tags; broadcast audience rules; saved audiences; report arrival metric |

## 11. Tests

- `api/internal/api/contacts_set_attributes_test.go`: merge, null, race with a host write, field errors, agent.
- `contact_export_test.go`: filters match the list, more than one page, formula cells, agent and limited key
  `403`, other workspace, audit; `blocked` and `undeliverable`.
- `contact_data_export_test.go`: contents, notes off by default, personal mailbox left out, third-party
  addresses absent, expiry, deletion removes files, `404` across workspaces.
- `contact_tags_test.go`, `automation_test.go`, `contact_imports` tests: limits, merge union, visibility, events.
- `broadcast_rules_test.go`: each rule and date op, day edges in a time zone, deleted source blocks, triggered.
- `broadcast_duplicate_test.go`, `broadcast_recipients_export_test.go`, `reports_hours_test.go` (DST week, sums
  equal `opened`, agent scope, backfill).
- `panel/test/`: filters-to-query mapping, grid layout from cells and week start.
- Panel check: `bun run format:check && bun run lint && bun run extract && bunx lingui compile --strict &&
  bun run build && bun run test` (all catalogs filled).

## 12. Docs

`docs/contacts.md` (editing, export, data export, tags, filters), `docs/custom-fields.md` (set_attributes),
`docs/broadcasts.md` (rules, saved audiences, duplicate, recipients CSV), `docs/automation.md` (tag actions),
`docs/reports.md` (busiest hours), `docs/mcp.md`, each in en, tr, de. `docs/architecture.md`: Contacts directory,
Broadcasts, Reports and "Privacy and data". `docs/roadmap.md`: the M52 section.

## 13. Left out

Company objects, tags in merge fields or the client API, tag-based triggers and triage, "or" groups between
conditions, live-linked saved audiences, web Analytics behaviour as an audience rule, open tracking, A/B tests,
journeys, scheduled or recurring sends, XLSX, scheduled contact exports, self-service data export by the contact,
a heatmap for replies or per member.

## 14. Items

| Key | Owner | Needs | What |
|---|---|---|---|
| Y-335 | yuva-api | | `set_attributes` |
| Y-336 | yuva-panel | Y-335 | Edit fields and addresses on a person |
| Y-337 | yuva-api | | Contact export, `blocked`/`undeliverable` |
| Y-338 | yuva-panel | Y-337 | Export all matching; filter by any contact field |
| Y-339 | yuva-api | | Data export |
| Y-340 | yuva-panel | Y-339 | Export data dialog |
| Y-341 | yuva-api | | Duplicate |
| Y-342 | yuva-api | | Recipients CSV |
| Y-343 | yuva-panel | Y-341, Y-342 | Duplicate and Download on broadcast pages |
| Y-344 | yuva-api | Y-337 | Tags: definitions, assignment, filters |
| Y-345 | yuva-api | Y-344 | Automation actions and import column |
| Y-346 | yuva-panel | Y-344 | Tags in People |
| Y-347 | yuva-api | | Date ops and activity rules |
| Y-348 | yuva-api | Y-347, Y-344 | Tag rule and saved audiences |
| Y-349 | yuva-panel | Y-345, Y-346, Y-348 | Audience builder and tag actions |
| Y-350 | yuva-api | | Busiest hours |
| Y-351 | yuva-panel | Y-350 | Hours grid |

## 15. Decisions made without the owner (confirm or revert)

- A data export leaves out personal mailbox conversations (an admin must not read a colleague's mail through
  it); deletion still removes them.
- "Did not click" means was sent the mail and did not click.
- A duplicate gets its own copy of the design.
- Contact and recipient exports are for owners, admins and unlimited keys only.
- Tag definitions are managed by owners, admins and keys; agents only put tags on people.
- First-reply time in busiest hours is grouped by when the customer wrote.
