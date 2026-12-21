# YuvaKit

## App updates

Yuva's own screens tell the user about a newer version in the App Store. One line at the app's root
shows it at launch, before anyone has signed in:

```swift
ContentView().yuvaUpdatePrompt(client)
```

Below the app channel's minimum version the prompt covers the whole app until it is updated. The
Update button opens the App Store; pass `onUpdate` to handle it yourself. Without our screens, read
`client.updates.state` and call `check()`, `openStore()` and `dismiss()` on `client.updates`.

## Push notifications

Push stays with your app. Yuva sends a `message.created` webhook to your backend; when
`data.contact.online` is false, your backend sends the push itself and puts the conversation's id
(`data.message.conversation_id`) in the payload as `yuva_conversation_id`, a top-level key next to
`aps`:

```json
{
  "aps": {
    "alert": { "title": "Acme Support", "body": "We have shipped a fix." },
    "sound": "default"
  },
  "yuva_conversation_id": "0192f0c4-6f1e-7b2a-9c1d-3e4f5a6b7c8d"
}
```

When the user taps it, pass the notification's `userInfo` to `Yuva.handleNotification` and open
that conversation:

```swift
func userNotificationCenter(
    _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse
) async {
    if let id = Yuva.handleNotification(response.notification.request.content.userInfo) {
        openConversationId = id
    }
}
```

`YuvaConversationsView(client:openConversationId:)` opens the thread when the binding is set.

## Privacy manifest

YuvaKit ships `PrivacyInfo.xcprivacy` in its resource bundle, and Xcode includes it in your app's privacy
report. It declares no tracking, `UserDefaults` access with reason `CA92.1`, and this data, linked to
the user and collected for app functionality: email address, customer support, other user content,
photos or videos, user ID, device ID and other diagnostic data. If your identity token carries `name`,
add Name to your app's own manifest and App Store answers. `YuvaAnalytics` has its own manifest.
