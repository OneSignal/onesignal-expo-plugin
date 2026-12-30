<p align="center">
  <a href="https://onesignal.com"><img src="https://raw.githubusercontent.com/OneSignal/sdk-shared/main/assets/onesignal_logo_icon.png" alt="OneSignal" width="80"></a>
</p>

<h1 align="center">OneSignal Expo Plugin</h1>

<p align="center">Push notifications, in-app messages, and Live Activities for Expo apps.</p>

## Overview

This plugin is an [Expo Config Plugin](https://docs.expo.dev/guides/config-plugins/). It extends the Expo config to allow customizing the prebuild phase of managed workflow builds (no need to eject to a bare workflow). For the purposes of OneSignal integration, the plugin facilitates automatically generating/configuring the necessary native code files needed to get the [OneSignal React-Native SDK](https://github.com/OneSignal/react-native-onesignal) to work. You can think of adding a plugin as adding custom native code.

## Supported environments:

- [The Expo run commands](https://docs.expo.dev/workflow/customizing/) (`expo run:[android|ios]`)
- [Custom clients](https://blog.expo.dev/introducing-custom-development-clients-5a2c79a9ddf8)
- [EAS Build](https://docs.expo.dev/build/introduction/)

## Compatibility

This plugin supports `react-native-onesignal` 5.x. Version 6.0.0 and newer drop CocoaPods, and this plugin still adds its notification and Live Activity targets to the Podfile when the app builds with CocoaPods (see [Swift Package Manager](#ios-swift-package-manager)). Keep `react-native-onesignal` on 5.x until a plugin release adds 6.x support.

### iOS: Swift Package Manager

CocoaPods trunk is read-only, so CocoaPods builds stay on OneSignal iOS SDK `5.8.1`. To get newer iOS SDK versions, build with Swift Package Manager (React Native 0.88 or later, `react-native-onesignal` 5.6.0 or later). `react-native-onesignal` 5.6.0 still pins iOS SDK `5.8.1`; 5.7.0 pins `5.9.0` and is the first to read `ONESIGNAL_DISABLE_IN_APP_MESSAGES`:

From Expo SDK 59.0.2, Swift Package Manager is the iOS default, and `"ios": { "useCocoaPods": true }` keeps an app on CocoaPods. On Expo SDK 58 and 59.0.0–59.0.1 it is a preview you opt in to:

```json
{
  "expo": {
    "experiments": { "swiftPackageManager": true }
  }
}
```

The plugin follows whichever Expo picks. Under Swift Package Manager, it links the `OneSignal-XCFramework` Swift package to the notification service extension and Live Activity widget instead of adding Podfile targets. Run `npx expo prebuild --clean` whenever you switch between CocoaPods and Swift Package Manager, in either direction: an in-place prebuild keeps the targets from the previous setup.

`disableLocation` and `disableInAppMessages` work differently under Swift Package Manager: `react-native-onesignal` reads `ONESIGNAL_DISABLE_LOCATION` and `ONESIGNAL_DISABLE_IN_APP_MESSAGES` when Swift packages are resolved, after prebuild. Set them to `true` in the environment that resolves packages and builds the app. For EAS Build, add them to the build profile's `env` in `eas.json`:

```json
{
  "build": {
    "production": {
      "env": { "ONESIGNAL_DISABLE_LOCATION": "true" }
    }
  }
}
```

### expo-notifications

On iOS, this plugin lets `expo-notifications` and OneSignal run in the same app with no extra setup. The package includes a small native module that Expo autolinks. It makes `expo-notifications` the notification center delegate during launch, and OneSignal handles its own notifications and passes the rest on. Without it, `expo-notifications` listeners do not receive local notifications on Expo SDK 57 and earlier.

The module does nothing on Expo SDK 58 and later, where `expo-notifications` registers itself, and in apps that do not install `expo-notifications`. Run `npx expo prebuild --clean` after you upgrade the plugin so the module is linked. See the [expo-notif example](examples/expo-notif) for details.

---

## Install

See the [Setup Guide](https://documentation.onesignal.com/docs/en/react-native-expo-sdk-setup) for setup instructions.

## Configuration in app.json / app.config.js

### Plugin

Add the plugin to the **front** of the [plugin array](https://docs.expo.dev/versions/latest/config/app/). It should be added automatically if you ran `npx expo install`. Just make sure it is the first plugin in the array and to configure any desired plugin props:

**app.json**

```json
{
  "plugins": [
    [
      "onesignal-expo-plugin",
      {
        "mode": "development"
      }
    ]
  ]
}
```

or

**app.config.js/ts**

```js
import withOneSignal from 'onesignal-expo-plugin/plugin';

export default {
  ...
  plugins: [
    withOneSignal({
      mode: 'development',
    }),
  ],
};
```

#### Plugin Prop

You can pass props to the plugin config object to configure:

| Plugin Prop                    |                |                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------ | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mode`                         | **required**   | Used to configure [APNs environment](https://developer.apple.com/documentation/bundleresources/entitlements/aps-environment) entitlement. `"development"` or `"production"`                                                                                                                                                                                                                    |
| `devTeam`                      | **deprecated** | Use [`ios.appleTeamId`](https://docs.expo.dev/versions/latest/config/app/#appleteamid) in your Expo config instead. Falls back to this value if `appleTeamId` is not set. e.g: `"91SW8A37CR"`                                                                                                                                                                                                  |
| `iPhoneDeploymentTarget`       | optional       | Target `IPHONEOS_DEPLOYMENT_TARGET` value to be used when adding the iOS [NSE](https://documentation.onesignal.com/docs/service-extensions). A deployment target is nothing more than the minimum version of the operating system the application can run on. This value should match the value in your Podfile e.g: `"15.0"`.                                                                 |
| `smallIcons`                   | optional       | An array of local paths to small notification icons for Android. Image should be white, transparent, and 96x96 in size. Input images will be automatically scaled down and placed in the appropriate resource folders. e.g: `["./assets/ic_stat_onesignal_default.png"]`. See https://documentation.onesignal.com/docs/customize-notification-icons#small-notification-icons.                  |
| `largeIcons`                   | optional       | An array of local paths to large notification icons for Android. Image should be white, transparent, and 256x256 in size. e.g: `["./assets/ic_onesignal_large_icon_default.png"]`. See https://documentation.onesignal.com/docs/customize-notification-icons#large-notification-icons.                                                                                                         |
| `smallIconAccentColor`         | optional       | The accent color to use for notification icons on Android. Must be a valid hex value, e.g: `"#FF0000"`                                                                                                                                                                                                                                                                                         |
| `iosNSEFilePath`               | optional       | The local path to a custom Notification Service Extension (NSE), written in Swift. The NSE will typically start as a copy of the [default NSE](https://github.com/OneSignal/onesignal-expo-plugin/blob/main/serviceExtensionFiles/NotificationService.swift), then altered to support any custom logic required. e.g: `"./assets/NotificationService.swift"`.                                  |
| `appGroupName`                 | optional       | Used to configure a custom iOS [App Group](https://documentation.onesignal.com/docs/ios-sdk-setup#step-3-create-an-app-group) name. If not provided, defaults to `"group.{ios.bundleIdentifier}.onesignal"`. e.g: `"group.com.example.myapp.onesignal2"`.                                                                                                                                      |
| `nseBundleIdentifier`          | optional       | Used to configure a custom bundle identifier suffix for the iOS Notification Service Extension. The full bundle identifier will be `"{ios.bundleIdentifier}.{nseBundleIdentifier}"`. If not provided, defaults to `"OneSignalNotificationServiceExtension"`.                                                                                                                                   |
| `disableNSE`                   | optional       | If `true`, the iOS Notification Service Extension (NSE) will not be added to the project. The NSE is required for badges, confirmed delivery, media attachments, and action buttons. Only disable this if you only need basic push notifications.                                                                                                                                              |
| `disableLocation`              | optional       | If `true`, the native OneSignal location module will be excluded from iOS and Android builds. Use this if your app does not call `OneSignal.Location` and should not link native location APIs. Under Swift Package Manager, iOS also needs `ONESIGNAL_DISABLE_LOCATION=true` at build time; see [Swift Package Manager](#ios-swift-package-manager).                                          |
| `disableInAppMessages`         | optional       | If `true`, the native OneSignal in-app messages module will be excluded from iOS and Android builds, so its web view code is not shipped. Use this if your app does not use in-app messages. Under Swift Package Manager, iOS also needs `ONESIGNAL_DISABLE_IN_APP_MESSAGES=true` at build time. See [Disabling In-App Messages](#disabling-in-app-messages).                                  |
| `enableFirebaseInstallationId` | optional       | Android only. If `true`, adds `firebase_messaging_installation_id_enabled=true` meta-data to the Android manifest so push registration uses the Firebase Installation ID (FID) path. If unset, the manifest is untouched (legacy FCM token path). If `false`, removes the entry from the app manifest if present. See [Firebase Installation ID (Android)](#firebase-installation-id-android). |
| `sounds`                       | optional       | An array of local paths to custom notification sound files (`.wav` only, ≤30 seconds). Files are copied into the app bundle on iOS and `res/raw/` on Android. e.g: `["./assets/notification_sound.wav"]`. See https://documentation.onesignal.com/docs/customize-notification-sounds.                                                                                                          |
| `liveActivities`               | optional       | Opt in to scaffolding an iOS Widget Extension target for OneSignal Live Activities. Use `{}` for the default `OneSignalWidget` target, or pass `targetName`, `bundleIdentifierSuffix`, `widgetFilePath`, or `deploymentTarget` to customize it. See [Live Activities](#live-activities).                                                                                                       |

### Disabling Location

When `disableLocation` is enabled, the plugin configures native dependency
resolution so `react-native-onesignal` excludes the location module. On iOS, it
writes the Podfile environment setting used during CocoaPods resolution (see
[Swift Package Manager](#ios-swift-package-manager) for SPM builds). On
Android, it writes `onesignal.disableLocation=true` to the generated Gradle
properties.

### Disabling In-App Messages

When `disableInAppMessages` is enabled, the plugin excludes the native in-app
messages module the same way as `disableLocation`. On iOS, it writes
`ENV['ONESIGNAL_DISABLE_IN_APP_MESSAGES']` to the Podfile and leaves the module
out of the extension targets, including targets added by an earlier prebuild.
Under Swift Package Manager, it skips the Podfile and logs the environment
variable to set instead (see
[Swift Package Manager](#ios-swift-package-manager)). On Android, it writes `onesignal.disableInAppMessages=true` to the generated Gradle
properties.

Some App Store reviewers have rejected apps over `OneSignalWebView`, which comes
from this module. With the module excluded, `OneSignal.InAppMessages` calls are
ignored. Android logs a warning once; iOS logs an error on each call. Prebuild fails if the installed
`react-native-onesignal` is older than 5.7.0, since older versions ignore the
flag.

With CocoaPods, removing the prop leaves the last value in the Podfile, including
the extension targets, and in the Gradle properties. To
turn the module back on, set `disableInAppMessages: false` or run
`expo prebuild --clean`.

### Firebase Installation ID (Android)

`enableFirebaseInstallationId: true` opts in to the Firebase Installation ID (FID) push registration path. The plugin only writes the manifest flag; the rest of the setup is owned by your app:

- Use `react-native-onesignal` 5.5.16 or newer (OneSignal Android SDK 5.11.0+). Prebuild fails on older versions.
- Set `android.googleServicesFile` in your Expo config to a `google-services.json` from your own Firebase project. Its client entry must match `android.package` (and every variant you build). Expo prebuild then applies the Google Services Gradle plugin.
- Resolve `com.google.firebase:firebase-messaging` 25.1.2 or newer. The OneSignal Android SDK declares a lower range, so force the version in your app, e.g. with a config plugin that adds a Gradle `resolutionStrategy`. Firebase Messaging 25.x requires `minSdkVersion` 23.
- Build with a development build or `expo run:android`. Expo Go is not supported.

Leaving the prop unset keeps the legacy FCM token path and requires none of the above. Setting it to `false` removes the flag from the app manifest, for example after an earlier `expo prebuild` without `--clean`; it never writes `false`. The flag is app-wide, so another dependency can also enable it through manifest merging; in that case the same setup applies even without this prop.

### Live Activities

Set `liveActivities` to an object to add the native iOS Widget Extension target and files required for OneSignal Live Activities. With CocoaPods the plugin also adds a Podfile target for it; under [Swift Package Manager](#ios-swift-package-manager) it links the `OneSignalFramework` product of `OneSignal-XCFramework` instead.

```json
{
  "plugins": [
    [
      "onesignal-expo-plugin",
      {
        "mode": "development",
        "liveActivities": {}
      }
    ]
  ]
}
```

The default widget target is `OneSignalWidget`, with a bundle identifier of `"{ios.bundleIdentifier}.OneSignalWidget"`. You can customize it:

```json
{
  "liveActivities": {
    "targetName": "MyWidget",
    "bundleIdentifierSuffix": "widget",
    "widgetFilePath": "./widgets/MyWidgetLiveActivity.swift",
    "deploymentTarget": "16.2"
  }
}
```

The default generated widget uses OneSignal's `DefaultLiveActivityAttributes`, so call `setupDefault()` from your app code after initializing OneSignal:

```js
import { OneSignal } from 'react-native-onesignal';

OneSignal.initialize('YOUR-ONESIGNAL-APP-ID');
OneSignal.LiveActivities.setupDefault();
```

Requirements:

- iOS 16.2+ for the generated widget target.
- A `.p8` APNs key. Apple does not support p12 certificates for Live Activities.
- `OneSignal.LiveActivities.setupDefault()` must be called before using OneSignal's Live Activity APIs.
- With CocoaPods, the widget target depends on `OneSignalXCFramework`, which mirrors the [Cross-platform Live Activity setup](https://documentation.onesignal.com/docs/cross-platform-live-activity-setup#3-add-the-onesignalxcframework-to-your-podfile) and avoids the React Native + `use_frameworks!` host/extension linkage conflict.

See the [Cross-platform Live Activity SDK setup](https://documentation.onesignal.com/docs/cross-platform-live-activity-setup) and [Live Activities developer setup](https://documentation.onesignal.com/docs/live-activities-developer-setup) for API usage and customization.

### OneSignal App ID

Add your OneSignal App ID to your [Expo constants via the `extra` param](https://docs.expo.dev/versions/latest/config/app/#extra):

**Example:**

```json
{
  "extra": {
    "oneSignalAppId": "<YOUR APP ID HERE>"
  }
}
```

You can then access the value to pass to the `initialize` function:

```js
import Constants from 'expo-constants';
import { OneSignal } from 'react-native-onesignal';
OneSignal.initialize(Constants.expoConfig.extra.oneSignalAppId);
```

Alternatively, pass the app ID directly to the function:

```js
OneSignal.initialize('YOUR-ONESIGNAL-APP-ID');
```

### Versioning

In your configuration file, make sure you set:

| Property               | Details                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `version`              | Your app version. Corresponds to `CFBundleShortVersionString` on iOS. It is a human-readable version number of an iOS app, and is typically in the format of "X.X.X" (e.g. "1.0" or "2.3.1"). It is the version number that is typically displayed to users in the App Store and in the app itself. This value will be used in your NSE\* target's plist file.                                                                       |
| `ios.buildNumber`      | Build number for your iOS standalone app. Corresponds to `CFBundleVersion` and must match Apple's specified format (e.g: "42" or "100"). The build number is used by the App Store and iOS to identify and track different versions of an app, and is typically incremented for each new release. It is a number typically used for the developer's and system reference. This value will be used in your NSE\* target's plist file. |
| `ios.bundleIdentifier` | Bundle identifier for your iOS standalone app. Corresponds to `CFBundleIdentifier`. It's a unique identifier string that is used to identify an iOS app or bundle. It is typically in the format of `"com.companyname.appname"` (e.g. `"com.example.myapp"`). This value will be used in your NSE\* target's plist and entitlements file.                                                                                            |

\* NSE = Notification Service Extension. Learn more about the NSE [here](https://documentation.onesignal.com/docs/service-extensions).

## EAS (Expo Application Services)

See our [EAS documentation](EAS.md) for help with EAS.

### iOS Credentials: OneSignal + EAS

To distribute your iOS application via EAS, you will need to ensure your credentials are set up correctly. See our [credentials setup guide for instructions](IOS_CREDENTIALS_EAS.md).

## Prebuild (optional)

Prebuilding in Expo will result in the generation of the native runtime code for the project (and `ios` and `android` directories being built). By prebuilding, we automatically link and configure the native modules that have implemented CocoaPods, autolinking, and other config plugins. You can think of prebuild like a native code bundler.

When you run `expo prebuild` we enter into a custom managed workflow which provides most of the benefits of bare workflows and managed workflows at the same time.

#### Why should I prebuild?

It may make sense to prebuild locally to inspect config plugin changes and help in debugging issues.

#### Run

```sh
npx expo prebuild
```

```sh
# nukes changes and rebuilds
npx expo prebuild --clean
```

**EAS Note:** if you choose to stay in a fully managed workflow by not prebuilding, EAS will still run `npx expo prebuild` at build time. You can also prebuild locally but remain in a fully managed workflow by adding the `android` and `ios` directories to your .gitignore.

## Run

The following commands will prebuild _and_ run your application. Note that for iOS, push notifications will **not** work in the Simulator.

```sh
# Build and run your native iOS project
npx expo run:ios

# Build and run your native Android project
npx expo run:android
```

---

## 🤝 Contributing

Contributions, issues and feature requests are welcome!<br />Feel free to check [issues page](https://github.com/OneSignal/onesignal-expo-plugin/issues).

## Show your support

Give a ⭐️ if this project helped you!

## OneSignal

- Website: https://onesignal.com
- Twitter: [@onesignal](https://twitter.com/onesignal)
- Github: [@OneSignal](https://github.com/OneSignal)
- LinkedIn: [@onesignal](https://linkedin.com/company/onesignal)

## 📝 License

Copyright © 2023 [OneSignal](https://github.com/OneSignal).<br />
This project is [MIT](https://github.com/OneSignal/onesignal-expo-plugin/blob/main/LICENSE) licensed.
