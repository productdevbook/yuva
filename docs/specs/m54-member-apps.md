# Member apps (M54, was M10; issues #18, #19)

Members answer from native iOS and Android apps with any Yuva server, without setup by the operator.
The server parts come first, then the apps. Tags: **[New]**, **[Change]** (what exists and why it
changes), **[Exists]** (read in the code, used as it is). Migrations are named by purpose.

## Decisions

- **[Exists]** The apps are OAuth clients of the server (authorization code, PKCE `S256`,
  `resource=<public URL>`), sign-in happens on the server's own page (code, passkey or single
  sign-on) in a system browser sheet, one grant is one member of one workspace, and
  `/v1/realtime` counts a first-party token as presence.
- **[Change]** M10 was "later, not scheduled". It is scheduled as M54.
- **[Exists]** A first-party `/v1` token may call a fixed list of member operations (#364).
  Credentials, members, invites, API keys, SSO, consent and workspace deletion stay session-only.
- **[Exists]** The two official apps are built-in clients (#364), on by default since the panel's consent
  page shows the device name and the warning (#368). Another app on the phone can claim `yuva://` and start
  the flow itself with the public client id; PKCE does not stop that, only the member reading that page does.
  Self-hosters configure nothing.
- **[Exists]** First-party grants are per device (#365): signing out on a phone, or a refresh race there,
  leaves the tablet signed in.
- **[Exists]** A first-party app writes no `via` (#364), so a reply from a member's phone does not read
  as if an assistant had written it. As built: the audit log and a subscription's consent proof still
  name the app.
- **[Exists]** Another workspace is added by authorizing again (the browser session makes it one tap).
  No endpoint trades one workspace's token for another's: a stolen token stays in one workspace.
- **[Exists]** `yuva://oauth/callback`. PKCE stops another app that claims the scheme from using an
  intercepted code; the consent screen names the device and warns to continue only for a sign-in
  the person just started.
- **[Exists]** Push goes server → relay → APNs or FCM. The server encrypts with a per-device
  AES-256-GCM key; the relay accepts no visible text from a server.
- **[Exists]** The relay is `yuva push-relay`, a subcommand in the server binary and image, not a
  separate `push-relay/` tree: it reuses `api/internal/apppush` and needs no new CI image (#367).
- **[Exists]** Apps live in `apps/ios` and `apps/android` (AGPL-3.0; store builds are published by the
  copyright holder under the CLA's sublicensing right, noted in `LICENSING.md`). Their `/v1` client
  is written by hand for the operations they use, like the SDKs. Nothing from `apps/` moves to `sdk/`.
  As built: `apps/ios` and `apps/android` sign in and hold the workspaces (#369, #374), read their conversations live
  (#370, #375), answer and sort them (#371, #376), show their pushes (#372, #377) and have the member's settings (#472, #473); the rest of the screens is **[New]** where nothing else is said.
- **[Exists]** iOS 27 (Swift 6.4, SwiftUI), Android 16+ (Compose, Material 3 Expressive), English,
  Turkish and German.

## Member app access

### Built-in clients

- **[Exists]** `yuva_client_ios` ("Yuva for iOS") and `yuva_client_android` ("Yuva for Android"),
  inserted by migration `member_app_clients` with `oauth_clients.kind = 'builtin'` and redirect
  `yuva://oauth/callback`. `oauthClient` accepts `builtin` like `registered`;
  `DeleteUnusedOAuthClients` skips it.
- **[Exists]** `YUVA_MEMBER_APPS` (`on` by default since #368). Off: authorize with a built-in id answers
  `invalid_client: member apps are turned off on this server`, their tokens get
  `403 member_apps_disabled` ("member apps are turned off on this server"). As built: `/oauth/token`
  answers the same `invalid_client` without spending the refresh token, and approving a request that was
  pending is `403 member_apps_disabled`. Pushes to their devices stop.
- **[Exists]** Clients in `YUVA_OAUTH_FIRST_PARTY_CLIENTS` stay first-party and get the same rules,
  except that they get the scopes they ask for that the role allows, not `memberAppScopes`.
- **[Exists]** `YUVA_PANEL=false` cannot ask for consent (`temporarily_unavailable`).

### Authorize and consent

- **[Exists]** `GET /oauth/authorize` takes `device_name` (1 to 100 characters, default the client name)
  and `workspace_id` (preselects; ignored if the person is not a member). Both are kept on
  `oauth_requests` and returned by `GET /v1/oauth/requests/{id}`. As built: `workspace_id` is returned
  only to a member of it, and a malformed value of either is `invalid_request` on the redirect.
- **[Exists]** For a built-in client the server ignores `scope` and asks for
  `memberAppScopes`: `conversations:read`, `conversations:write`, `messages:write`, `messages:redact`, `drafts:send`,
  `notes:write`, `contacts:read`, `contacts:write`, `inboxes:read`. None is a manager
  scope, so a phone token never holds owner or admin configuration rights. As built: the approval must name
  all of them; one left out is `400 validation_failed` "the Yuva app cannot work without messages:write; allow
  everything it asks for, or deny the request". The app is the member's inbox and has no screens for part of
  it, so a partial set is refused instead of granted, and never widened behind the member's back.
- **[Exists]** Approving a first-party request with `drafts_only` or `inbox_ids` answers
  `400 validation_failed` "a member app signs in as you; it cannot be limited to inboxes or to
  drafts". The app acts with the member's role and inbox access, nothing more.

### Operations

A first-party token (`resource` = public URL, not drafts-only, not inbox-limited) may call the
operations in `operationScopes` under its scopes, plus `memberAppOperations` (both **[Exists]**, but for the
device operations). As built: the conversation and activity operations need `conversations:read` and
`UnscheduleMessage`, `SetMySignature` and `DeleteMySignature` need `messages:write`, so a listed client cannot read past the scopes chosen at consent;
the built-in clients hold both. `send_at` works as in a session, on `UpdateMessage` with `drafts:send` too,
and the member's drafts show their `bcc`.

- Person: `GetMe`, `UpdateMe`, `SetMyAvatar`, `DeleteMyAvatar`, `GetPersonAvatar`, `GetWorkspaceLogo`.
- Conversations: `MarkConversationRead`, `MarkConversationUnread`, `Pin`/`UnpinConversation`,
  `Star`/`UnstarConversation`, `SetMemberTyping`, `UnscheduleMessage`.
- Activity: `ListMentions`, `MarkMentionSeen`, `MarkMentionsSeen`, `ListFeed`, `MarkFeedRead`,
  `SnoozeFeed`, `MarkFeedDone`, `GetFeedCounts`.
- Settings: `GetNotificationSettings`, `UpdateNotificationSettings`, `SetInboxNotifications`,
  `DeleteInboxNotifications`, `ListMySignatures`, `SetMySignature`, `DeleteMySignature`,
  `ListMyAddresses`.
- Signed-in apps: `ListMyApps`, `RevokeMyApp` (#365). A listed client signs out only itself (`403
  member_session_required` for another app): its consent names no such right.
- Devices: `ListMyDevices`, `CreateMyDevice`, `DeleteMyDevice`, `TestMyDevice` (#366).

The principal of such a token carries the person id and the grant's SSO settings, so the existing
handlers and `ssoScope` apply unchanged; a grant made through single sign-on sees only its workspace
in `GET /v1/me`. Anything else stays `403 member_session_required`. API keys and third-party grants get the
same `403` on every operation above; a `/mcp`-only token gets `401 token_wrong_resource`, as everywhere on
`/v1`. Owner, admin and agent
differ only as they do in a session. Another workspace's ids stay `404`; another workspace in
`Yuva-Workspace` stays `403 workspace_mismatch`. Idempotency keys of a first-party token are claimed
as the member (`callerMember`), so a retry after signing in again does not send twice.

### Token, discovery, session life

- **[Exists]** `OAuthTokenResponse` has `workspace_id` and `member_id` (first-party only): without
  them the app cannot tell which membership of `GET /v1/me` the token is for.
- **[Exists]** `GET /v1/version` has `member_apps: {api: 1, push: bool}` (`push` is false with
  `YUVA_PUSH_RELAY=off`), omitted when the apps are off or the panel is not served. An app refuses a server without it: "This server does not accept
  the Yuva app. Ask its administrator to update Yuva or to turn member apps on."
- **[Exists]** First-party refresh tokens live 90 days (rolling), not 30: an agent who is on leave
  stays signed in. Others are unchanged (#365). As built: a grant approved through
  single sign-on ends 30 days after its approval, as long as a session made that way lasts, whatever is
  refreshed: Yuva does not ask the provider again in between, so a person disabled only there is out by then.
  Its last tokens end with it and a refresh is `invalid_grant`.
- **[Exists]** First-party only: reusing a refresh token within 60 seconds of its use, while its
  successor is unused, replaces the successor pair and issues a new one, so one lost response on a mobile
  network does not sign the member out. Later
  reuse still revokes (#365). As built: the window runs from the first use, however often it is repeated,
  and a repeat with another `resource` is `invalid_target` and changes nothing. The replaced access token stops
  working and the replaced refresh token counts as spent without a successor: presenting it, even within the
  60 seconds, is reuse and revokes the grant, so a stolen token replayed in the window is found out by the
  phone's next refresh. The app refreshes one at a time, and its notification extension never does.
- **[Exists]** Migration `member_app_grants`: `oauth_grants.per_device`, `device_name`;
  `oauth_tokens.successor_id` (`oauth_requests.device_name` and `workspace_hint` came with
  `member_app_clients`); the unique index
  becomes `WHERE revoked_at IS NULL AND NOT per_device`. At most 20 live device grants per member
  and workspace; the 21st revokes the least recently used (#365). As built: a listed client's grant from
  before the migration stays shared until it is revoked, and counts in `GET /v1/me/apps`, not in the 20.
- **[Exists]** The hourly retention job revokes a device grant with no unexpired refresh token, so
  Connected apps does not collect dead rows (#365). As built: only grants older than an hour, so a sign-in
  whose code is not exchanged yet survives; no audit entry. It deletes the grant's device.

### Lost phone

Built with #365.

- **[Exists]** `GET /v1/me/apps` → `{items: [MemberApp]}`, `MemberApp {id, client_name, device_name,
  workspace_id, workspace_name, created_at, last_used_at?, current}`, first-party grants of the
  person in every workspace. `DELETE /v1/me/apps/{grantId}` → 204, `404 not_found` "no such
  connected app". Session or first-party token; an SSO session or grant sees and revokes only its
  workspace. As built: most recently used first, and a device grant stays listed (and is signed out with the
  others) when the operator no longer lists its client.
- **[Exists]** `DELETE /v1/me/sessions` and `DELETE /v1/me/passkeys/{id}` also revoke the person's
  first-party grants; the former answers `{revoked, apps_revoked}`.
- **[Exists]** E-mail `member_app_connected` (en, tr, de; device, workspace, link to sessions) on each
  new device grant. As built: sent at approval; the link is the profile page, which lists the sessions.
- **[Exists]** Owners and admins see and revoke every grant in Connected apps; removing a member,
  deleting the account or the workspace removes grants by cascade.
- **[Exists]** Audit `oauth_grant.created` and `oauth_grant.revoked`, `details.device`, and
  one revoked entry per workspace for person-level revocation. As built: that entry names the most
  recently used app, with `grants_revoked` and `devices` when there were several. `OAuthGrant` has
  `device_name` for Connected apps.

## Native push

### API

- **[Exists]** `GET /v1/me/devices` → `{items: [MemberDevice]}` (the member's, this workspace),
  `POST /v1/me/devices` → 201, `DELETE /v1/me/devices/{deviceId}` → 204,
  `POST /v1/me/devices/{deviceId}/test` → 202 with the `PushNotification` sent.
- `MemberDeviceCreate {platform: ios|android, environment: production|sandbox, token, app_id, key,
  name?}`; `key` is 32 random bytes, base64, made by the app. Posting again for the same grant
  replaces what the row holds and keeps its `id`; the same token elsewhere in the workspace moves to the caller.
  `name` defaults to the grant's device name.
- `MemberDevice {id, platform, app_id, name, current, created_at, updated_at, last_success_at?,
  last_failure_at?, last_error?}`; token and key are never returned.
- Register needs a first-party token (`403 member_app_required` "only a member app registers a
  device"). List, delete and test also take a member session. Keys and other grants get
  `403 member_session_required`.
- Errors: `400 validation_failed` "platform must be ios or android", "environment must be production
  or sandbox", "token must be 1 to 1024 characters", "app_id must be 1 to 155 characters", "key must
  be 32 bytes, base64"; `404 push_disabled` "this server does not send push to member apps";
  `404 not_found` "no such device". As built: list and delete work with the relay off.

### Table

- **[Exists]** Migration `member_devices`: `member_devices(id, workspace_id, member_id, grant_id,
  platform, environment, token, app_id, key bytea, name, created_at, updated_at, last_success_at,
  last_failure_at, last_error)`, unique `(workspace_id, token)` and `(workspace_id, grant_id)`,
  cascading from the grant. `key` is sealed with the master key and added to `sealedColumns`.
  Revoking a grant deletes the row in the same transaction.
- **[Exists]** `push_relay_keys(relay_url, server_id, key bytea, created_at)`: server-wide, the written
  exception to `workspace_id`. A key the master key can no longer open is dropped and fetched again,
  so a master key rotation does not re-seal it.

### Sending

- **[Exists]** Every place that pushes (messages, SLA, scheduled send, failed replies, forwarded mail,
  broadcast replies, monitors) asks `pushTargetsFor` for browsers and devices, so a server without VAPID keys
  pushes to apps. Migrations tell their owner by e-mail only and push to neither. Event preferences, inbox overrides,
  away, viewing, pause and quiet hours apply unchanged **[Exists]**.
- **[Exists]** Job `push_device_send` (outbound queue, 5 attempts, 30 s for each relay request), args `{workspace_id,
  device_id, payload, ttl, urgency, collapse_id, message_id?}`. Before each attempt: grant live,
  member still sees the inbox (`pushStillAllowed`), `ssoGate` passes, apps on.
- **[Exists]** `dropPushes` on redaction covers the new kind.
- **[Exists]** Plaintext is the `PushNotification` JSON plus `badge` (the member's unread feed count),
  at most 2,500 bytes (the body is cut first, then the title). Wire form: base64 of `nonce(12) || ciphertext || tag`,
  additional data = the device id as text (`d` on the wire). `badge` is counted when the push is sent.
- **[Exists]** `YUVA_PUSH_RELAY`: URL (default `https://push.useyuva.com`), or `off`. https, no private
  address unless webhooks allow private ones. Nothing is contacted until a device exists.
- **[Exists]** The key is fetched by the first send (`POST {relay}/v1/servers`), one row per relay URL.
  `401 invalid_key`: drop, fetch once more. `410`: delete the device. `429`, `5xx`, network: retry,
  after `Retry-After` when given, which costs no attempt and never outlasts the TTL.
  Other `4xx`: record `last_error` (our words, never the relay's), no retry. Registration never waits on the relay.

### Relay

**[Exists]** `yuva push-relay` (#367): no database, no payload or token in storage or logs. Errors are the
server's problem JSON.

- `POST /v1/servers` (empty) → 201 `{server_id, key}`; the key is `server_id` signed with
  `YUVA_RELAY_SECRET`. 10 per address a day: `429 rate_limited`.
- `POST /v1/push`, `Authorization: Bearer <key>`, `{platform, environment, app_id, token, device_id,
  payload, collapse_id?, urgency: normal|high, ttl}` → 200 `{}`.
- `401 invalid_key` "unknown relay key"; `403 server_blocked` "this server is blocked";
  `422 app_not_served` "this relay does not send to this app"; `400 validation_failed`;
  `413 payload_too_large` "payload is larger than 3500 characters"; `410 token_gone` "the device
  token is no longer valid"; `429 rate_limited` with `Retry-After`; `502 upstream_unavailable`
  "APNs or FCM did not accept the message; try again".
- Limits per process: 600 a minute and 100,000 a day per server, 60 a minute per server and device
  token, 240 a minute per device token from all servers, so one server cannot use up a phone's total.
  `YUVA_RELAY_BLOCKED` lists server ids.
- iOS: alert with localization key `push_fallback`, `mutable-content: 1`, fields `y` (payload) and
  `d` (device id). Android: data message with `y`, `d`, high priority when `urgency` is high.
- As built: `payload` must be base64, `device_id` a UUID (sent on as it came), `ttl` 0 to 2419200 seconds,
  `collapse_id` at most 64 printable characters; APNs and FCM get a hash of the server id and it, so one server
  never replaces another's notification. A forwarded address may carry a port; what is no address shares one
  key. `app_not_served` is another bundle id on iOS, a token of
  another Firebase project on Android, or a platform without credentials. APNs' `BadDeviceToken` is `410` only
  once a push has succeeded in that environment since the start, else `502`: it is also the answer to
  wrong settings.
- Config: APNs key, key id, team id, bundle id; FCM service account. The relay sees device tokens,
  server addresses, sizes and times; the guide says so. A self-built app needs its own relay.

## Screens and states (both apps)

Every list has loading, empty, error with retry, and offline (cached, with the time) states.

- **Server** (**[Exists]**, iOS #369, Android #374)**:** "useyuva.com" or "Your own server" (URL; https only). Errors: unreachable; not a Yuva
  server; the refusal above; the metadata issuer differs from the URL ("Use the address <issuer>").
  As built: "useyuva.com" signs in at `https://app.useyuva.com`, where the hosted server is. Of a typed address only
  the host and port count, and `https://` may be left out. The last error has a button that goes on with the
  server's own address.
- **Accounts and workspaces:** switcher of signed-in workspaces across servers with unread counts
  from `GET /v1/me`; "Add workspace", "Add server". `invalid_grant` shows "You were signed out" on
  that workspace only; `not_a_member` removes it; `sso_required` offers signing in again.
  **[Exists]** (iOS #369, Android #374). As built: removing a member deletes the grant, so a removed member's app gets
  `invalid_grant` and shows "You were signed out"; the workspace is removed on `not_a_member` or when `GET /v1/me`
  no longer lists the membership the token is for. While the operator has the apps off, the workspace says so and
  keeps its tokens. Signing out without a connection takes the workspace off the device at once; the refresh
  token waits in the Keychain or the encrypted store until `/oauth/revoke` answers. A workspace opens on its inbox (iOS #370,
  Android #375); who is signed in and "Sign Out" are behind the account button.
- **Inbox** (iOS **[Exists]**, #370, swipes #371; Android **[Exists]**, #375, swipes #376)**:** Mine, Unassigned, All, Starred, Snoozed, Closed; inbox
  filter; search; pull to refresh; swipe to close, snooze, assign. Agents see only their inboxes **[Exists]**.
  As built: Mine and Unassigned show open conversations, like the counts beside them, and Unassigned leaves out
  automatic mail; All is open and pending; Starred is any status. A search looks in every status, within the inbox
  filter. A list that failed loads again when the live connection is back. On Android swiping a row towards the
  start closes or reopens it, towards the end asks until when to snooze it; a long press offers every action, assigning
  too, because a Material row has one action for each direction.
- **Conversation** (iOS **[Exists]**, #370; Android **[Exists]**, #375)**:** timeline with messages, notes, events, typing and who else is viewing;
  attachments; e-mail HTML in a web view with scripts off, remote content blocked until "Load
  images", links opening in the browser. `404` shows "This conversation is gone".
  As built: the page has no scripts, frames or forms, its policy and a block list both refuse other servers, and
  "Load images" lets only pictures through. HTML, SVG and unknown files are offered to share, never shown. A message
  of the AI agent is named "AI agent" (`author.ai`), and while `ai.state` is `handling` a line says that it is
  answering, with "Take Over" beside it, which assigns the conversation to the member; the server stops the agent
  (#371, #376). A merged conversation offers the one it went to.
- **Composer** (iOS **[Exists]**, #371; Android **[Exists]**, #376)**:** reply or note, mentions, canned replies, signature, attachments from camera, photos
  and files, send and close, schedule, undo. A collision or refused send keeps the text and shows the
  server's `detail`. Delegates who only read get no composer,
  and no way to send, edit or retry what is in the timeline or the outbox.
  As built: undo works for 6 seconds, in which the reply has not left the device; "Edit" puts one that waits or was
  refused back into the composer; a reply and a note never mix, the one being written waits until the other is sent.
  The text and files of a reply go along, in sight, when switching to a note for the first time; a note stays a note,
  and a file that arrives after switching stays with the one it was chosen for.
  A draft the server keeps is changed in place, so it keeps its recipients, sender, design and files; one with HTML of
  its own is edited in the panel. Files of one message are at most 100 MiB together, whatever the server allows.
  A mentioned team is sent as its members. The signature is offered where the
  answer goes out by e-mail and can be left out. What is being written is kept for each conversation, also when the
  app is stopped. A scheduled reply stays in the timeline with "Do Not Send", which makes it a draft.
- **Outbox** (iOS **[Exists]**, #371; Android **[Exists]**, #376)**:** offline sends are kept with one `Idempotency-Key` each and sent in order. The server
  keeps keys 24 hours **[Exists]**, so an item older than 20 hours is not sent by itself: "Not sent.
  Check the conversation, then send again."
  As built: every item also has a `client_id`, so the server stores it once whatever happens to the key. A lost
  answer is asked for again with the same key; "Send Again" takes a new key and the same `client_id`, because the
  server repeats a refusal for its key. A refused or old item does not hold back the ones after it. What arrived
  while its answer was lost is recognised by its `client_id` in the timeline; an item that may have arrived is only
  sent again as it is, never edited. Items, files and drafts are kept for
  each account until they are sent. "Sign Out" says how many would be deleted; an account the server signed out keeps
  them for the next sign-in.
- **Actions** (iOS **[Exists]**, #371; Android **[Exists]**, #376)**:** assign (member, team), status, snooze, priority, labels, spam. No trash, merge,
  delete or export.
- **Contact** (iOS **[Exists]**, #371; Android **[Exists]**, #376)**:** details, earlier conversations, notes; edit name and attributes.
- **Activity** (iOS **[Exists]**, #370; Android **[Exists]**, #375)**:** feed and mentions with read, snooze, done.
- **Settings** (iOS **[Exists]**, #472; Android **[Exists]**, #473)**:** profile, availability, pause, quiet hours, event toggles, per-inbox overrides,
  devices and signed-in apps, signature, language, cache size and clear, "Delete account" (opens the
  server's account page, as the stores require a path), sign out.
  As built on iOS: it is what the account button opens. A change shows at once and goes back with the server's reason
  when it is refused or there is no connection. Quiet hours and the events of an inbox are stored as a whole, so they are
  read again before a change; a signature that was not saved stays in its editor. The first quiet hours send the device's time zone along, as the server
  needs one. Each other signed-in app is signed out there after a question that names it, and leaves the
  list when the server has done it (`RevokeMyApp` takes the token of Yuva's own apps for every app of the person); the job title is
  changed in the panel, as `UpdateMember` is not open to member apps. The language is the one of the panel and of
  the server's messages; the app itself follows the device. Clearing the cache leaves the outbox and the drafts.
  As built on Android: the same; the push permission row is under Notifications.
- **Push** (iOS **[Exists]**, #372; Android **[Exists]**, #377)**:** permission is asked after the first sign-in with a short reason; denied shows a row in
  Settings with a link to system settings. Tap opens the conversation in the right workspace. Quick
  reply sends with an `Idempotency-Key`; failure posts a local notification that keeps the text.
  A payload that cannot be decrypted shows the fallback text only.
  As built on iOS: the row is under Notifications in Settings. The device is registered again
  with the same key each time the app opens. "Reply" is offered only when the push quotes a customer, asks for the
  phone to be unlocked and goes through the outbox without the undo time; not sent after 20 seconds, the local
  notification says so, and it goes away when the outbox has sent the reply. A reply refused because the member was
  removed is said too, without the customer's name. The badge adds the last known count of every workspace. Two members
  of one workspace on a phone share its token, and the server keeps the last to register: the other account shows "Off"
  and is registered again when that one signs out.
  As built on Android: the row is under Notifications in Settings. The Firebase values come from
  the build (Gradle properties `yuva.firebase.project`, `.app_id`, `.api_key` and `.sender_id`); without them the app
  works and the row says that notifications are not available. The device is registered again with the same key each time
  the app opens, and in the background when Google gives it a new token, with a job that waits for a connection. A server
  sends the pushes of a workspace to one member on a phone: with two of them signed in it is the last who signed in, the
  other one's row says so, and signing out gives them back at once. A conversation has one notification for each workspace, which a later push replaces and opening the
  conversation takes away; with several workspaces it names its own. Signing out takes away the workspace's
  notifications and its key, a push that comes after that is dropped, and a quick reply on its way shows nothing more; when
  the server ended the membership instead, a notification keeps the text of the reply. "Reply" is offered only when the push quotes a
  customer, asks for a locked phone to be unlocked and goes through the outbox without the undo time, once, as the
  member the push was for; not sent after 8 seconds, a notification says so, and it goes away when the outbox has sent
  the reply. `badge` updates the unread count of that workspace in the list; there is no number on the app's icon.
  Channels: messages, other activity, replies that were not sent.
- **Large screens** (iOS **[Exists]**, #370; Android **[Exists]**, #374 and #375, from 600 dp)**:** list and detail side by side on iPad, tablets and unfolded phones.

## Data on the device

Tokens and device keys in the Keychain (access group shared with the notification extension, this
device only) and the Android Keystore. iOS tokens **[Exists]** (#369), as built: one refresh at a time inside the app,
repeated with the same token when the answer is lost, for less than the server's 60 seconds, and the new pair
is saved before it is used. For each account refreshing, signing in again and signing out wait for each other, and
a grant to revoke is noted in the Keychain before the account is forgotten; one that cannot be noted keeps its tokens
until it can. A new grant is noted for revocation until its workspace is on the list (the note names its sign-in, so one that could not be
deleted is not sent while that sign-in is in use), and tokens without a workspace are
revoked at the next start. The push keys
**[Exists]** (#372) are in an access group of their own, the only one the notification extension can read: it
decrypts without a request, never holds a token and never refreshes, so the two need no lock.
Android tokens **[Exists]** (#374), as built: the same order of refreshing, saving and revoking; a new grant is noted for
revocation until its workspace is on the list, and tokens without a workspace are revoked at the next start. Tokens, grants still to
revoke and a sign-in waiting for the browser are encrypted with an AES-256-GCM key that never leaves the Keystore, in
app-private files that no backup or device transfer copies; so a sign-in also ends when the system has stopped the app
behind the browser. The push keys **[Exists]** (#377), one for each workspace, are encrypted the same way, kept before the
server gets them and deleted on sign-out. The cache holds lists and conversations opened in the last 30 days, in
app-private storage excluded from backups. It is wiped on sign-out (which also calls
`/oauth/revoke`, where the server removes the device with the grant), `invalid_grant` and `not_a_member`. Redaction,
deletion and inbox access events purge what they name; `410 cursor_expired` or `resync_required`
(events are kept 7 days **[Exists]**) reloads from the server. **[Exists]** on both (#371, #376), as
built: the last event applied is kept with the cache, so what was removed while the app was closed is purged when it
is back; when those events are no longer there, the whole cache goes. Downloaded attachments go with their messages,
and a download that a removal overtakes is asked for again. A conversation that is open when it is removed, moved or its
inbox is taken away shows nothing until the server has answered, and after signing out nothing more is written for the
account. No third-party crash or analytics SDK.

## Realtime, webhooks, audit

**[Exists]** One socket for the workspace on screen, with the bearer token, `viewing` frames and
`last_event_id`; the server closes it when the access token expires, so the app refreshes and
reconnects. Entering the background sends `viewing: null` and closes it (iOS **[Exists]**, #370; Android **[Exists]**, #375). No new realtime event or
webhook: devices and grants are private to the person.

## Panel

- **[Exists]** Consent for a first-party client: title "Sign in to the Yuva app", device name,
  workspace (preselected), no scope, product or drafts-only controls, the warning above. It approves a
  built-in client with every scope the workspace offers. As built: a listed client is titled with its own name,
  its access is listed to read, and it is approved with what it asks for; when it asks for nothing, without the
  scopes other clients must tick themselves. Under the access it says what every member app's token may do
  without a scope (`memberAppOperations`): the person's profile, availability and notifications, and reading their
  workspaces, signatures, addresses and signed-in apps; for the Yuva app also signing the other apps out.
- **[Exists]** Settings → Notifications lists member devices beside browsers (test, remove). As built: in the one
  push card, also where the browser cannot receive push or the server has no VAPID keys. Removing a phone lasts
  until its app is opened again, which registers it anew; the confirmation says so and points to signing the
  app out under Profile. With app push off (`member_apps.push`) phones are listed and removable, not counted
  as push targets, and Test is disabled.
- **[Exists]** Settings → Profile (where the sessions are) and the account page list signed-in apps with
  "Sign out"; "Sign out everywhere else" says apps are signed out too, and shows also when only apps are
  signed in. Connected apps shows the device name and does not count member apps as assistants.
- Strings in all 47 panel languages; the lists have loading, empty and error states, and the consent and
  list screens work at 390 px (consent is usually opened on a phone).

## Tests

- **[Exists]** `api/internal/api/member_app_test.go`: session, built-in token, listed first-party, third-party
  `/v1`, `/mcp` token and API key against every operation class; SSO grant; other workspace; no
  `via`; idempotency across grants.
- **[Exists]** `member_app_grants_test.go`: two devices, grace window, revocation, sessions and passkey removal.
- **[Exists]** `member_devices_test.go`: register errors, preferences and quiet hours, no VAPID keys, redaction,
  lost access, a fake relay that decrypts.
- **[Exists]** `api/internal/pushrelay/relay_test.go`: keys, limits, blocking, fake APNs and FCM, no payload in logs.
- Apps: unit tests for the OAuth flow, refresh, decryption (one shared fixture) and outbox; CI
  builds both (`apps-ios`, `apps-android` jobs, path-filtered). **[Exists]** for sign-in and refresh on iOS
  (`apps/ios/YuvaTests`, #369) and Android (`apps/android/app/src/test`, #374): requests sharing one refresh, a lost
  answer, revocation, SSO, the Keychain or the encrypted store. The Android Keystore itself is tested on an emulator
  (`src/androidTest`), not in CI. Also for reading (#370, #375): values of a later server, the mail page's policy,
  paging, live changes, reconnecting, lost access; for the outbox and the cache (#371, #376): order, one key for each item, a
  lost answer, a restart, undo, 20 hours, refusals, sign-out, and what each event purges; for push on iOS (#372): the payload in
  `api/internal/api/testdata/device_push.json`, which `TestDevicePushFixture` opens on the server, registration, the
  badge, taps and quick replies. The simulator runs no notification extension for `simctl push`, so the whole path needs
  a phone.
  Push on Android (#377): the payload in `api/internal/api/testdata/device_push.json`, which `TestDevicePushFixture` opens
  on the server, registration, replacement, sign-out and quick replies. Delivery through FCM needs the project's values (#373).

## Docs

`docs/member-apps.md` (en, tr, de): what the relay sees and running a relay (**[Exists]**, #367); connect,
workspaces, push, lost device, turning apps or the relay off. `configuration.md`, `headless.md` (en, tr, de),
`architecture.md` (OAuth and MCP, Member notifications, the `workspace_id` exceptions),
`roadmap.md` (M54), `LICENSING.md`, privacy text for the store listings. Each pull request updates
what it changes.

## Releases

App version = repository version; build numbers are the store's highest plus one. Store review gets
a demo workspace and a mailbox that receives its sign-in code, given in the private review notes;
the server gets no fixed code or other bypass.

## Left out

Owner and admin configuration, reports, analytics, broadcasts, help center, roadmap and status
screens; compose of designs; trash, merge, export; passkey management inside the app; app lock with
biometrics; clearing a delivered notification when read elsewhere; badges summed across servers in
the background; a watch, widgets, share extension, calls; Huawei and de-googled Android push; social
channels, AI models run by Yuva, open tracking.
