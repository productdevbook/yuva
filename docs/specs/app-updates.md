# App updates (M47)

Status: released in `v0.8.0`, milestone M47 (M47.1–M47.4).

An app that uses the Yuva SDK tells its users when a newer version is in the store, and can stop
versions that are too old. The prompt is on by default.

## Platform facts

- **Android.** Google's in-app updates library (`com.google.android.play:app-update`) is under the Play
  Core SDK Terms of Service, not a permissive license, so `sdk/` does not depend on it. The SDK opens
  the store page; a host that adds the library itself takes over through a callback.
- **iOS.** No update prompt API. `https://itunes.apple.com/lookup?id=…&country=…` (also `bundleId=`)
  returns `version`, `minimumOsVersion`, `trackViewUrl`, `bundleId`, cached by Apple for hours. The prompt is ours.
- Google Play has no public version lookup: the Android version is typed by a member.

## Settings (app channel)

`AppChannel.updates`, `AppChannelInput.updates` (absent fields keep their value):

| Field | Meaning |
|---|---|
| `prompt` | Show the soft prompt. Default `true`, also for existing channels. |
| `message` | Optional text replacing the SDK's own: a map of language tag to plain text (300 characters each), like feedback category names. `{}` is the SDK's own text. |
| `ios.app_store_url` | The App Store link; only `https://apps.apple.com/…/id<digits>`. Gives id and country. Without it the lookup uses `push.apns.bundle_id` with country `us`; without both, iOS has no known version. |
| `ios.minimum_version`, `android.minimum_version` | Versions below are blocked. Empty by default. |
| `android.latest_version` | Typed by a member. |
| read only, iOS | `latest_version`, `minimum_os_version`, `store_url`, `checked_at`, `last_error` |

Validation:

- A version is 1–4 dot-separated numbers (`1.12.0`), at most 50 characters.
- A minimum above the known latest version of that platform is refused: it would lock every user out
  with nothing to update to. A minimum for iOS needs a known store version; for Android, a `latest_version`.
- Only those who may change channels may change this; minimum versions are audited.

## Store lookup

A River job looks up each iOS app every 6 hours and at once after the link or bundle id changes. The
save that changes the link looks it up in the request, so the member sees the version or the reason
it was not found. The host is fixed (`itunes.apple.com`), id, bundle id and country are validated and
encoded, redirects are not followed, the body is capped, the timeout is short. A failed or empty
lookup keeps the last known version and sets `last_error`; changing the app clears the old version.
Clients never name the app to look up: the channel key is public, and a forged id would send users to
another app's page.

## Client contract

`ClientInbox.app_update`, for `app` channels only, in the session and in the sessionless
`GET /client/v1/channels/{channel_key}`:

```json
{
  "prompt": true,
  "message": "…",
  "ios": { "latest_version": "2.4.0", "minimum_version": "2.0.0", "minimum_os_version": "17.0", "store_url": "https://apps.apple.com/…" },
  "android": { "latest_version": "2.4.0", "minimum_version": "2.0.0" }
}
```

A platform with nothing known is absent. `message` is one string in the request's language (else the inbox's `default_locale`, `en`, the first), absent when none is set. A change reaches open
clients with the `inbox.updated` frame, as other inbox settings do.

## SDK behaviour (Swift and Kotlin alike)

1. The installed version is `CFBundleShortVersionString` / `versionName`. Compared number by number,
   missing parts are 0. A version that cannot be read (either side) never prompts; for `versionName`, a suffix
   after `-` or `+` is ignored.
2. `required` when installed < minimum. Else `available` when `prompt` is on, installed < latest, the
   device's OS is at least `minimum_os_version`, and this latest version was not dismissed. Else none.
3. `available`: title, text, "Update", "Later". "Later" stores that version; a newer one prompts again.
4. `required`: full screen, only "Update", cannot be dismissed (back, swipe). It goes away when the
   answer changes.
5. Checked at start and on return to the foreground, at most once an hour. No session is created and no
   contact is needed. An error, a timeout or an unknown key shows nothing and never blocks; nothing
   required is remembered across starts.
6. Yuva's own screens show it without any code. One line at the app's root shows it at launch:
   `.yuvaUpdatePrompt(client)` in SwiftUI, `YuvaUpdatePrompt(client)` in Compose. Never twice at once.
7. Headless: the state is observable on the client, with functions to open the store and to dismiss.
8. `onUpdate` lets a host handle the Update button itself (e.g. Play in-app updates); by default iOS
   opens `store_url` and Android `market://details?id=<own package>`, falling back to the web page.
9. Strings in every language each SDK ships.

## Panel

Settings › product › app channel: an "App updates" section after push, in the existing edit-in-place
pattern: switch, App Store link with the version found and when, Android latest version, the two minimum versions with a
plain warning of what they do, the message. It shows how the prompt looks. It says the prompt reaches
only versions built with an SDK that has it.

## MCP

`create_app_channel` and `update_app_channel` take and return the same settings.

## Accept

- A channel created before the migration answers `prompt: true` and no minimum.
- Saving a real App Store link shows its current version; a wrong link says so and stores no version.
- A minimum above the store version is refused.
- On both platforms: an older build shows the soft prompt once per version; below the minimum the app
  is blocked; with Yuva unreachable the app opens normally.
