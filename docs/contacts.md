# Contacts

A contact is a person who wrote to you, chatted, or was added by your app or a file. The panel's Contacts
section lists them, and everything it does is open to the API under `/v1/contacts`. This guide covers finding
contacts, duplicates and merging, a contact's timeline, saved contact views, importing contacts from and
exporting them to a CSV file, exporting everything held about one person, and tags. Customers' messages and notes are described in [Headless](headless.md); lists and consent in
[Mailing lists](lists.md).

## 1. Find contacts

`GET /v1/contacts` lists contacts, newest first, or most recently active first with `sort=last_seen`. `q`
searches names, e-mail addresses and external ids; `kind` is `known` (an e-mail address or an external id) or
`visitor` (neither); `has_open` keeps contacts with or without an open conversation you can see; `inbox_id`
and `product_inbox_id` keep the contacts of one inbox or of a product; `blocked` keeps blocked contacts (`true`)
or the others (`false`); `undeliverable` keeps contacts with or without an address that must not be mailed,
because it bounced, complained or was suppressed by hand; `tag_id` keeps the contacts that carry a
[tag](#9-tags), and repeated up to 10 times those that carry all of them. It needs `contacts:read`. With
`lists:read` each contact also carries `list_ids`, the lists it is on. Every contact has `online`, true when a
connection of the contact to the live chat was seen in the last 75 seconds, the same rule as
`GET /v1/contacts/{contactId}/presence`.

To filter by what your app sends with [identity](identity.md), give `attribute.<key>=<value>`, for example
`attribute.plan=pro`. A contact matches when that attribute holds exactly the value. A key that is a
[contact custom field](custom-fields.md#3-contacts) is compared as its type (a number, or `true` and `false`);
any other key matches the stored text, and also a number or boolean when the value reads as one. Use up to 10
keys, each once, and all must match. A key with other characters than letters, digits, `_`, `.` and `-` (up to
64), a repeated key or a value that does not fit the field answers `400 validation_failed` with `field`.

`GET /v1/contacts/counts` gives the numbers behind the tabs, under the same filters: `total`, `known`, `visitor`
and `has_open`. Each count stops after a second; one that did not finish is left out and `count_unavailable` is
`true`.

In the panel, **Filter** in People offers plan and country, every contact custom field, and the checks for an open
conversation, blocked and undeliverable. A `select` field offers its options, a checkbox Yes and No (No finds people
whose value is No, not those without one), and any other field takes the exact value; press Enter to apply it. A value
the API refuses shows its message under the input. **Save this filter** keeps all of them in a view.

## 2. Duplicates and merging

`GET /v1/contacts/duplicates` lists pairs that are probably one person, paged (up to 50 a page). A pair has
the reason `same_name` (names match once lower-cased, without accents and extra spaces, at least 3 characters;
a one-word name also needs an e-mail address on the same domain, not a free-mail domain such as gmail.com) or
`same_external_id` (the same external id in two inboxes and a matching name). Contacts known only from
personal mailboxes you do not read are left out. If the search takes longer than two seconds the page is empty
with `incomplete: true`.

`PUT /v1/contacts/duplicates/dismissals` with `a` and `b` hides a pair that is not a duplicate; `DELETE` with
`a` and `b` as query parameters brings it back. A dismissal goes when either contact is deleted or merged.

`POST /v1/contacts/{contactId}/merge` merges another contact into this one (`contacts:write`). The contact in the
path keeps its id and gains the other's e-mail addresses, external ids, attributes (its own value wins on a
key both have), tags, name and locale when it has none, and every conversation. By default the contact you keep wins;
`prefer` lists what takes the other contact's value instead: `name`, `locale` or `attributes.<key>`, each only
when the other has a value. The other contact is deleted, and identity tokens and inbound mail for its
addresses find the kept one. A list subscription belongs to one address, so a person on the same list under two
addresses keeps both subscriptions, each with its own consent history.

Finding duplicates and merging are for owners, admins and keys not limited to inboxes. A merge is in the
[audit log](operations.md#audit-log) as `contact.merged`, and the contact's timeline shows it.

An external id carries `verified`: `true` when your app set it through a signed identity token, `false` when
it came from `/v1`, a list import or before this was recorded. Do not rely on an unverified id to prove who
someone is.

## 3. Timeline

`GET /v1/contacts/{contactId}/timeline` shows what happened with a contact, newest first, up to 50 items a
page. It is read from what Yuva already keeps, never message text or subjects:

| Kind | Needs | What |
|---|---|---|
| `conversation_started`, `conversation_closed`, `rated` | `conversations:read` | The conversation's id and the rating. |
| `visit` | `analytics:read` | A [consented analytics visit](analytics-consent.md). |
| `subscribed`, `unsubscribed` | `lists:read` | A list's consent events. |
| `bounced` | | An address of the contact bounced or complained. |
| `merged` | | Another contact was merged into this one. |

A kind you may not read is left out, and conversations, visits and lists are those of inboxes you can
access. `kinds` (comma-separated) keeps only the ones you name.

## 4. Saved contact views

[Saved views](headless.md#saved-views) hold either conversation or contact filters. Give `object: "contact"` when
you create one: its `filters` are those of `GET /v1/contacts` (`q`, `kind`, `has_open`, `inbox_id`,
`product_inbox_id`, `blocked`, `undeliverable`, `tag_id` (several separated by commas), `sort` and `attribute.<key>`), checked the same way. `object` is set when you create a view
and never changes, and `GET /v1/views` lists views of one `object` at a time. A member keeps up to 50 personal
views of each object, the workspace 50 and each team 50. Writing a contact view needs `contacts:read`.

## 5. Import contacts

Upload a CSV file of contacts without a list: nobody is subscribed, so no consent statement is asked for or
recorded. It runs like [importing subscribers](importing.md): the same file rules and limits, one import at a
time per workspace, and the same steps. Owners, admins and keys may import.

| Call | Does |
|---|---|
| `POST /v1/contact-imports` | Upload `file` as multipart (and optionally a `mapping` as JSON). `202`; the import is `validating`, then `ready` with `counts`, `columns` and a `preview`. Needs `contacts:write`. |
| `GET /v1/contact-imports`, `GET /v1/contact-imports/{importId}` | List imports, newest first, or read one (`contacts:read`). |
| `PATCH /v1/contact-imports/{importId}` | Change the column mapping while it is `ready`; the file is checked again. |
| `POST /v1/contact-imports/{importId}/start` | Start it. Needs a column mapped to `email` (`422 email_column_required`). `409 not_ready` or `409 import_running` otherwise. |
| `DELETE /v1/contact-imports/{importId}` | Stop it and delete the file. Contacts it already created or filled stay. |
| `GET /v1/contact-imports/{importId}/errors` | The refused rows as CSV, until 7 days after it ends. |

Rows are found by e-mail address. An address that belongs to a contact only fills that contact's missing name,
locale and attributes (`existing`); any other valid address creates a contact. Invalid, repeated and role
addresses, and domains that take no mail, are refused as in a list import; suppressed and opted-out addresses
are not, because nothing is sent. An `external_id` column is ignored, since an external id belongs to an inbox.
Contacts are written 1,000 to a transaction, with no `contact.updated` events or webhooks per row and no
[triggered e-mails](broadcasts.md#8-triggered-e-mails); poll the import for its progress.

A `tags` column, here and when [importing subscribers](importing.md), holds names of your [tags](#9-tags) separated by
`;`, such as `vip; partner`. Upper and lower case do not matter. New and existing contacts get these tags and keep the
ones they have; an empty cell removes nothing. Only existing tags are added: a name no tag has is ignored, and
`counts.unknown_tags` says how many different names that were. Create the missing tags before you start the import, and
they are added too. A contact has at most 20 tags: once it does, the rest of its row's tags are left out. A
contact that exists in inboxes the importing key does not reach gets none, as when you tag it directly: `counts.not_tagged`
counts these rows, and the download of refused rows lists them as `not_tagged`. In the `mapping`
the column's `field` is `tags`.

## 6. Change one attribute

`PATCH /v1/contacts/{contactId}` with `attributes` replaces them all. To change some and keep the rest, also what
your app wrote since you read the contact, send `set_attributes` (`contacts:write`):

```json
{"set_attributes": {"plan": "pro", "trial_ends": null}}
```

Each key is set, `null` removes it, and keys you do not name stay. Give up to 50 keys of letters, digits, `_`, `.`
and `-` (up to 64 characters). Sending `attributes` too, another key, or attributes over 16 KiB in total answers
`400 validation_failed`; a value that does not fit a [contact custom field](custom-fields.md#3-contacts) answers
`400 field_invalid` with `field`. Nothing is written then. A `contact.updated` event is sent, and an attribute that
newly matches a [triggered e-mail](broadcasts.md#8-triggered-e-mails) starts it unless you pass `skip_triggers: true`.

## 7. Export contacts

`GET /v1/contacts/export` downloads every contact that matches as one CSV file, `contacts-YYYY-MM-DD.csv`, newest
first. It takes the filters of `GET /v1/contacts` (`q`, `kind`, `has_open`, `inbox_id`, `product_inbox_id`,
`blocked`, `undeliverable`, `tag_id` and `attribute.<key>`), and `id`, repeated up to 100 times, for only the contacts you
name. There is no `sort`, `cursor` or `limit`.

```bash
curl -OJ -H "Authorization: Bearer $YUVA_API_KEY" \
  "https://yuva.example.com/v1/contacts/export?kind=known&attribute.plan=pro"
```

| Column | Holds |
|---|---|
| `id`, `name`, `locale`, `blocked` | The contact. |
| `emails` | The addresses, separated by spaces. |
| `external_ids` | `<inbox name>:<external id>`, separated by `; `. |
| `inboxes` | The names of the contact's inboxes, separated by `; `. |
| `created_at`, `last_seen_at` | RFC 3339 in UTC; `last_seen_at` is empty when never active. |
| `conversations`, `open_conversations` | Counts, spam left out. |
| `lists` | The names of the lists the contact is on. Only with `lists:read`. |
| `tags` | The names of the contact's tags, separated by `; `. |
| `field_<key>` | One column for each [contact custom field](custom-fields.md#3-contacts), in field order. |
| `attr_<key>` | One column for each other attribute the exported contacts have, sorted, up to 200. |
| `other_attributes` | Attributes without a column of their own, as a JSON object. |

Inboxes, external ids, lists and counts cover only the inboxes you can see. A cell that starts with `=`, `+`, `-`,
`@`, a tab or a carriage return gets a leading `'`, so a spreadsheet does not run it as a formula. If the server
cannot read a later page, the connection is cut: check that the download finished, and discard a partial file.

Owners, admins and keys not limited to inboxes may export (`contacts:read`); others get `403 forbidden`. Each
finished export is in the [audit log](operations.md#audit-log) as `contacts.exported`, with the number of contacts and
the names of the filters used, never their values. Assistants cannot export contacts through [MCP](mcp.md).

In the panel, owners and admins press **Export all matching** in People for everyone the current tab, search and
filters keep, also beyond the rows shown. To export only some, select up to 100 people and press **Export**.

## 8. Export one person's data

When someone asks for a copy of what you hold about them, make an archive of it. The server writes a ZIP in the
background:

```bash
curl -X POST -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"include_internal_notes": false, "include_attachments": true}' \
  "https://yuva.example.com/v1/contacts/$CONTACT_ID/data-exports"
```

The answer is `202` with the export's `id` and `status`: `queued`, `running`, `done` or `failed`. Read
`GET /v1/contacts/{contactId}/data-exports/{exportId}` until it is `done`, then download from `download_url`. Stop at
`failed` too: it does not change any more, `error` says why (`too_large` or `internal`), and you make a new one.
`GET /v1/contacts/{contactId}/data-exports` lists the latest 20, and `DELETE` on one removes it with its file.

| File | Holds |
|---|---|
| `manifest.json` | When it was made, the options, how many of each thing, and what was left out and why. |
| `contact.json` | Name (also as the visitor typed it), addresses, external ids, attributes, tags, language, device, whether blocked. |
| `conversations/<id>.json` | One file for each conversation, spam and trash included: subject, inbox, status, times, rating, feedback, custom fields, the pages it started on and was last on, and messages. |
| `attachments/<message id>/<name>` | The files of those messages, unless `include_attachments` is `false`. |
| `participations.json` | Messages this person wrote in other people's conversations. |
| `subscriptions.json`, `consent.json`, `suppressions.json` | Mailing lists, the consent record, and addresses that get no mail. |
| `mailings.json` | Broadcasts and triggered e-mails: sent, clicked, replied, unsubscribed. |
| `discussions.json`, `visits.json`, `devices.json` | Posts and votes, identified Analytics visits, and apps and chat sessions with their dates. |
| `notes.json` | Contact notes and conversation notes. Only with `include_internal_notes`. |

Not in the archive: the address fields of other people and of members, forwards to other people, raw e-mails, drafts,
push and session tokens, and conversations in a member's personal mailbox; the manifest counts those conversations and
forwards. Message text is copied as it was written, so an address or a name quoted inside a message stays: read the
archive before you hand it over.

An export is kept for 7 days, then deleted with its file. It goes earlier when the contact is deleted or merged into
another, when one of their messages is redacted, when someone else who wrote in one of their conversations is deleted,
or when one of their conversations is deleted for good; make a new one then. A workspace runs three at a time: a fourth gets `429 rate_limited` with `Retry-After`. Downloading before it is done
is `409 export_not_ready`. An archive over 2 GiB fails with `error` `too_large`; export again without attachments.

Owners, admins and keys not limited to inboxes may do this, with `contacts:read` and `conversations:read`; agents get
`403 forbidden`. The [audit log](operations.md#audit-log) records `contact.data_export_created` and, for each download,
`contact.data_downloaded`. Assistants cannot do it through [MCP](mcp.md).

In the panel, owners and admins open the person and choose **Export data** under **More actions**, then whether to
**Include internal notes** and **Include attachments**. You can close the dialog while the file is prepared; open it
again to download the file, see when it expires or delete it. If the files are too large, press **Export without
attachments** there.

## 9. Tags

Tags describe people, for example `vip` or `partner`. They belong to the whole workspace and are separate from
conversation labels, which describe one conversation. Contacts never see them.

| Call | Does |
|---|---|
| `GET /v1/contact-tags` | Every tag by name: `id`, `name`, `color`, `created_at` (`contacts:read`). |
| `POST /v1/contact-tags` | Create one from `name` (up to 64 characters) and an optional `color` (`#rrggbb`). |
| `PATCH /v1/contact-tags/{tagId}` | Rename or recolour it. Contacts and views keep it. |
| `DELETE /v1/contact-tags/{tagId}` | Delete it, take it off every contact and out of every saved view. |

Creating, changing and deleting tags is for owners, admins and keys with `contacts:write`; agents get `403 forbidden`.
Names are unique whatever their case (`409 tag_taken`), and a workspace has at most 200 (`409 limit_reached`). The
[audit log](operations.md#audit-log) records `contact_tag.created` and `contact_tag.deleted` with the name.

In the panel, owners and admins manage them under **Settings › People tags**. Tags show on the person's page and next to
their conversations, where `$` opens the picker. In People, **Filter** finds everyone with all the tags you pick, and with
people selected **Add tag** and **Remove tag** change them together.

Every contact carries `tag_ids`, in [webhooks](webhooks.md) too. Everyone who may change a contact may tag it, agents
included. `tag_ids` on `POST /v1/contacts` and `PATCH /v1/contacts/{contactId}` replaces the contact's tags, at most 20.
To add or remove tags on 1 to 100 contacts and keep the others they have:

```bash
curl -X POST -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"contact_ids": ["'$CONTACT_ID'"], "add": ["'$TAG_ID'"], "remove": []}' \
  "https://yuva.example.com/v1/contacts/tags"
```

The answer has `changed`, how many contacts changed, and `failed`, a list of `contact_id`, `code` and `detail`: `not_found`
for a contact you do not see, `limit_reached` for one that would pass 20 tags. The others are written. Naming a tag
that does not exist, or the same tag in `add` and `remove`, is `400 validation_failed` and changes nothing.

[Automation rules](automation.md#4-actions) and [imports](#5-import-contacts) can tag people too. A rule that names a deleted
tag is not changed, and its runs fail.

Each contact whose tags change sends `contact.updated`, except in an import; deleting a tag does not. Merging two contacts keeps the tags
of both, even over 20. Assistants use `list_contact_tags` and `tag_contacts` through [MCP](mcp.md).
