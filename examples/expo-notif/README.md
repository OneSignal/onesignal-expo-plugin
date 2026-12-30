# OneSignal + expo-notifications Example

This Expo app is a focused repro harness for testing OneSignal alongside `expo-notifications`, especially the notification response listener conflict discussed in [GitHub issue #177](https://github.com/OneSignal/onesignal-expo-plugin/issues/177).

The app registers `expo-notifications` listeners before initializing OneSignal, then logs events from both libraries:

- `Notifications.addNotificationReceivedListener`
- `Notifications.addNotificationResponseReceivedListener`
- `Notifications.getLastNotificationResponseAsync`
- `OneSignal.Notifications.addEventListener('click', ...)`

## Setup

The demo uses the shared OneSignal app `1154c350-e715-4b71-a58b-1b84b6745baa` by default. To use your own app, copy `.env.example` to `.env` and set `EXPO_PUBLIC_ONESIGNAL_APP_ID`:

```sh
cp .env.example .env
```

Install dependencies from this directory:

```sh
vp install
```

## Run

Use a development build on a physical device for push notification testing:

```sh
vp run ios
vp run android
```

## Test Flow

1. Tap **Request Permissions**.
2. Tap **Schedule Expo Local Notification**, background the app if needed, then tap the local notification. The event log should show `Expo response`.
3. Wait for a OneSignal push ID, then tap **Send OneSignal Push** and tap the push notification. Compare whether the event log shows `OneSignal click`, `Expo response`, or both.

## Native Configuration

`app.config.ts` enables:

- `expo-notifications` before `onesignal-expo-plugin` in the plugin list
- The local `withExpoNotificationsDelegate` compatibility plugin
- OneSignal development mode
- `com.onesignal.example` as the iOS bundle ID and Android package, on team `99SW8E36CT`
- iOS remote-notification background mode and development push entitlement

### iOS compatibility with expo-notifications

OneSignal sets a placeholder `UNUserNotificationCenter` delegate when the app
binary loads. Up to Expo SDK 57, `expo-notifications` finds that delegate and
does not register its own, so its listeners do not receive non-OneSignal
notifications.

`onesignal-expo-plugin` handles this for you. The package includes a small
native module that Expo autolinks. During launch, the module sets Expo's
`NotificationCenterManager` as the delegate. OneSignal hooks into that
delegate, handles its own notifications, and passes all other notifications on
to Expo. You do not add any code, and `AppDelegate.swift` does not change. Run
`expo prebuild --clean` after you upgrade the plugin.

From Expo SDK 58, `expo-notifications` registers itself next to an existing
delegate, and the module does nothing. The module also does nothing in an app
without `expo-notifications`.

On Expo SDK 57 and earlier, Expo still logs `NotificationCenterManager
encountered already present delegate` at launch. The module replaces the
delegate after that log, so the warning does not mean that something failed.

What to expect when both SDKs are installed:

- OneSignal handles each notification event first and then passes it on to
  Expo. So Expo listeners also receive OneSignal pushes.
- For a OneSignal push, `content.data` is empty in Expo. Expo reads that field
  from a `body` key, and OneSignal pushes do not have one. To identify a
  OneSignal push on iOS, check `request.trigger.payload.custom.i`.
- OneSignal decides how its own pushes show in the foreground. Expo's
  `setNotificationHandler` result does not apply to them.
- The module needs OneSignal method swizzling. Do not set
  `OneSignal_disable_swizzling` in `Info.plist`.

We tested the module on an iOS 26.5 simulator with Expo SDK 53, 54, 55, 56, 57
and 58, `react-native-onesignal` 5.6.1 and OneSignal iOS SDK 5.8.1. The tests
covered local notifications and OneSignal-shaped pushes sent with
`xcrun simctl push`, in the foreground and after a tap. We also checked that an
app without `expo-notifications` builds and runs unchanged.

On an iPhone with iOS 27.2.1 and Expo SDK 57, we also tested local notifications
and real OneSignal pushes in the foreground, after a background tap and after a
cold-start tap.

Keep the generated `ios` directory ignored. Run `vp run clean` to regenerate
it.

In the future, we want the OneSignal SDK to support local notifications
directly so apps do not need to install another notification plugin with
overlapping responsibilities.
