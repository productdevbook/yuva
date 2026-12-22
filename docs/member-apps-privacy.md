# Privacy of the Yuva apps

The Yuva apps for iOS and Android are clients of one Yuva server, the one you sign in to. They have no
tracking: no analytics, crash reporting or advertising, and no account with us beyond the one on that server.

## What the app stores on your phone

| What | Where and how long |
|---|---|
| Sign-in tokens and the key that opens your notifications | In the iOS Keychain, on this device only, or encrypted with a key of the Android Keystore. Until you sign out. |
| Your workspaces: server address, workspace name, your name, e-mail address, role and unread count | In the app's private storage, until you sign out. |
| Conversations you opened, with names, addresses and messages, and your team's names, inboxes, labels and canned replies | In the app's private storage, for up to 30 days. |
| Files you opened | In the app's cache, until the app next starts. **Clear cache** in the settings removes these and the conversations sooner. |
| Replies, notes and drafts not sent yet, with their files | In the app's private storage, until sent, deleted or signed out. |

None of it goes into the phone's backup. Signing out deletes it. Sign out before you delete the app: an iPhone
can keep the sign-in in its Keychain until the app is installed again.

## Where data goes

| To | What |
|---|---|
| Your Yuva server | Everything you read and write, your sign-in, the name of your device and, for notifications, its push token and key, and what you change in the settings, including a photo you choose. Whoever runs that server is responsible for this data. |
| A push relay, then Apple or Google | When notifications are on: the push token, the app's ID and the notification, encrypted so that only your phone can read it. The relay also sees the server's address, the size and the time. |
| Google (Android) | Firebase Cloud Messaging gives the phone its push address. The app contacts it only after you allow notifications. |
| The senders of an e-mail | Only when you press **Load images**: their server then learns that the e-mail was opened. |

A link you open goes to your browser. Nothing is sold or shared for advertising.

## Permissions

| Permission | Why |
|---|---|
| Notifications | To tell you about new messages. Optional. |
| Camera (iOS) | To take a photo and attach it. Asked only when you do. |

Photos and files are picked with the system's picker, so the app sees only what you choose.

## Deleting your data

Signing out removes what the app keeps of that workspace. Your account and your messages are on the server:
**Delete account** in the app's settings opens the server's account page, where you delete it; you can also ask whoever runs the server.

More: [Member apps](member-apps.md).
