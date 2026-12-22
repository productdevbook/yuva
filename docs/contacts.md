# Contacts

A contact is a person who wrote to you, chatted, or was added by your app or a file. The panel's Contacts
section lists them, and everything it does is open to the API under `/v1/contacts`. This guide covers finding
contacts, duplicates and merging, a contact's timeline, saved contact views, and importing contacts from and
exporting them to a CSV file. Customers' messages and notes are described in [Headless](headless.md); lists and consent in
[Mailing lists](lists.md).

## 1. Find contacts

`GET /v1/contacts` lists contacts, newest first, or most recently active first with `sort=last_seen`. `q`
searches names, e-mail addresses and external ids; `kind` is `known` (an e-mail address or an external id) or
`visitor` (neither); `has_open` keeps contacts with or without an open conversation you can see; `inbox_id`
and `product_inbox_id` keep the contacts of one inbox or of a product; `blocked` keeps blocked contacts (`true`)
or the others (`false`); `undeliverable` keeps contacts with or without an address that must not be mailed,
because it bounced, complained or was suppressed by hand. It needs `contacts:read`. With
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
key both have), name and locale when it has none, and every conversation. By default the contact you keep wins;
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
`product_inbox_id`, `blocked`, `undeliverable`, `sort` and `attribute.<key>`), checked the same way. `object` is set when you create a view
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
`blocked`, `undeliverable` and `attribute.<key>`), and `id`, repeated up to 100 times, for only the contacts you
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
