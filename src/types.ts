/**
 * Configuration for the iOS Widget Extension target that hosts Live Activities.
 */
export type OneSignalLiveActivityProps = {
  /**
   * (optional) Custom widget extension target name. Defaults to "OneSignalWidget".
   * The full bundle identifier becomes "{ios.bundleIdentifier}.{bundleIdentifierSuffix ?? targetName}".
   */
  targetName?: string;

  /**
   * (optional) Suffix appended to ios.bundleIdentifier for the widget extension. Defaults to targetName.
   */
  bundleIdentifierSuffix?: string;

  /**
   * (optional) Local path to a custom Live Activity widget Swift file. If omitted, ships a default
   * widget built on `DefaultLiveActivityAttributes` so it works with `OneSignal.LiveActivities.setupDefault()`.
   */
  widgetFilePath?: string;

  /**
   * (optional) IPHONEOS_DEPLOYMENT_TARGET for the widget extension. Defaults to "16.2" (ActivityKit minimum).
   * Values below 16.2 are clamped with a warning. Independent of the NSE's `iPhoneDeploymentTarget` prop.
   */
  deploymentTarget?: string;
};

/**
 * OneSignalPluginProps refer to the properties set by the user in their app config file (e.g: app.json)
 */
export type OneSignalPluginProps = {
  /**
   * (required) Used to configure APNs environment entitlement. "development" or "production"
   */
  mode: 'development' | 'production';

  /**
   * (optional) Used to configure Apple Team ID. You can find your Apple Team ID by running expo credentials:manager e.g: "91SW8A37CR"
   * @deprecated Use `ios.appleTeamId` in your Expo config instead. This prop will be removed in a future major release.
   */
  devTeam?: string;

  /**
   * (optional) Target IPHONEOS_DEPLOYMENT_TARGET value to be used when adding the iOS NSE. A deployment target is nothing more than
   * the minimum version of the operating system the application can run on. This value should match the value in your Podfile e.g: "15.0".
   */
  iPhoneDeploymentTarget?: string;

  /**
   * (optional) The small notification icons for Android.  Images will be automatically scaled up/down, the recommended size
   * is 96x96 to always scale down.
   */
  smallIcons?: string[];

  /**
   * (optional) The accent color to use for notification icons on Android. Must be a valid Android color resource, for example: "#FF0000"
   */
  smallIconAccentColor?: string;

  /**
   * (optional) The large notification icons for Android. Images will be automatically scaled up/down to 256x256.
   */
  largeIcons?: string[];

  /**
   * (optional) Local path to a custom Notification Service Extension (NSE) source file.
   * Both Swift (`.swift`) and Objective-C (`.m`) are supported. For `.m`, an optional sibling
   * `NotificationService.h` will be picked up if present; otherwise the plugin's default header
   * is used. Typically a copy of `serviceExtensionFiles/NotificationService.swift` or
   * `NotificationService.m`, altered to support custom logic.
   */
  iosNSEFilePath?: string;

  /**
   * (optional) Used to configure a custom iOS app group name. If not provided, defaults to "group.{ios.bundleIdentifier}.onesignal".
   * @see https://documentation.onesignal.com/docs/ios-sdk-setup#step-3-create-an-app-group
   */
  appGroupName?: string;

  /**
   * (optional) Used to configure a custom bundle identifier suffix for the iOS Notification Service Extension.
   * The full bundle identifier will be "{ios.bundleIdentifier}.{nseBundleIdentifier}".
   * If not provided, defaults to "OneSignalNotificationServiceExtension".
   */
  nseBundleIdentifier?: string;

  /**
   * (optional) If true, the iOS Notification Service Extension (NSE) will not be added to the project.
   * The NSE is required for badges, confirmed delivery, media attachments, and action buttons.
   * Only disable if you only need basic push notifications.
   */
  disableNSE?: boolean;

  /**
   * (optional) If true, the native OneSignal location module will be excluded from iOS and Android builds.
   * OneSignal.Location APIs will not collect location and will no-op or return false.
   */
  disableLocation?: boolean;

  /**
   * (optional) If true, the native OneSignal in-app messages module will be excluded from iOS and Android builds,
   * so its web view code is not shipped. Requires react-native-onesignal 5.7.0+.
   * Do not call OneSignal.InAppMessages APIs when this is enabled.
   */
  disableInAppMessages?: boolean;

  /**
   * (optional, Android only) If true, sets `firebase_messaging_installation_id_enabled=true` in the Android manifest so
   * push registration uses the Firebase Installation ID (FID) path instead of the legacy FCM token API.
   * Requires the app's own Firebase project (`android.googleServicesFile`), `firebase-messaging` 25.1.2+
   * and `react-native-onesignal` 5.5.16+ (OneSignal Android SDK 5.11.0+). If unset, the manifest is untouched; if false, the app's own entry is removed.
   */
  enableFirebaseInstallationId?: boolean;

  /**
   * (optional) An array of local paths to custom notification sound files (.wav only).
   * Files are added to the iOS app bundle and Android res/raw/.
   * @see https://documentation.onesignal.com/docs/customize-notification-sounds
   */
  sounds?: string[];

  /**
   * (optional) Opt in to scaffolding an iOS Widget Extension target for Live Activities.
   * Presence of this prop enables Live Activity setup. Requires iOS 16.1+ and a .p8 APNs key.
   * @see https://documentation.onesignal.com/docs/cross-platform-live-activity-setup
   */
  liveActivities?: OneSignalLiveActivityProps;
};
