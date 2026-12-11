# OneSignal Expo No-IAM Demo

This is a small Expo app for testing `disableInAppMessages: true` in the OneSignal Expo plugin. It initializes OneSignal, requests push permission, and checks whether the in-app messages module was excluded.

## Setup

The demo uses the shared OneSignal app `1154c350-e715-4b71-a58b-1b84b6745baa` by default. To use your own app, copy `.env.example` to `.env` and set `EXPO_PUBLIC_ONESIGNAL_APP_ID`:

```sh
cp .env.example .env
```

## Run

```sh
vp run ios
vp run android
```

After changing the plugin or `app.config.ts`, regenerate the native projects:

```sh
vp run clean
```

After pulling dependency changes, also reinstall:

```sh
FORCE_SETUP=1 vp run clean
```

## Check the exclusion

Tap **Check In-App Messages Module**. It calls `OneSignal.InAppMessages.setPaused(false)`, then shows what `getPaused()` returns:

- `true`: the module is excluded. The SDK ignores the setter and logs that the module is missing (an error on iOS, a single warning on Android).
- `false`: the module is still linked.

## Native Configuration

The OneSignal Expo plugin configures native dependency resolution so the app builds without the OneSignal in-app messages module. It uses `react-native-onesignal` 5.7.0, the first version that reads `ONESIGNAL_DISABLE_IN_APP_MESSAGES`.

`app.config.ts` enables:

- `disableInAppMessages: true` for the OneSignal plugin
- `com.onesignal.example` as the iOS bundle ID and Android package, on team `99SW8E36CT`
- iOS remote-notification background mode and development push entitlement
- `ENV['ONESIGNAL_DISABLE_IN_APP_MESSAGES'] = 'true'` in the generated Podfile
- `onesignal.disableInAppMessages=true` in the generated Android Gradle properties
