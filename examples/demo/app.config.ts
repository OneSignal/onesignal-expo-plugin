import { existsSync } from 'fs';
import { join } from 'path';

import { ConfigContext, ExpoConfig } from '@expo/config';
import type { ConfigPlugin } from '@expo/config-plugins';
import { withGradleProperties, withProjectBuildGradle } from '@expo/config-plugins';
import withOneSignal from 'onesignal-expo-plugin/plugin';

// Inline mirror of `@expo/config-plugins`'s `PropertiesItem` discriminated
// union — re-declared here because the type lives at a deep import path
// (`@expo/config-plugins/build/utils/Properties`) that isn't part of the
// package's public type exports.
type GradlePropertiesItem =
  | { type: 'comment'; value: string }
  | { type: 'empty' }
  | { type: 'property'; key: string; value: string };

// Tweaks `android/gradle.properties` for faster local builds. Defined inline
// rather than as a `./plugins/...` file because @expo/config evaluates this
// file through a TS transform applied only to app.config.ts — a relative
// `import` resolves through Node's CJS resolver, which won't load `.ts`.
// The iOS signing plugin lives in `./plugins/withIosManualReleaseSigning.js`
// (plain JS, so the CJS path works) for an additional reason: it must
// register *after* the OneSignal plugin so its mods see the NSE/Widget
// targets. Listing it as a string entry in `plugins:` after `onesignal-...`
// is the only way to control that registration order.
// In House profiles only allow production push; CI sets APS_ENVIRONMENT for
// the device archive. Local and simulator builds stay on development.
const apsEnvironment = process.env.APS_ENVIRONMENT === 'production' ? 'production' : 'development';

// E2E sets DEMO_BUNDLE_ID=com.onesignal.sdkdemo DEMO_TEAM_ID=DL8TF3X4K3; that
// bundle ID is registered to the enterprise team only.
const demoBundleId = process.env.DEMO_BUNDLE_ID?.trim() || 'com.onesignal.example';
const demoTeamId = process.env.DEMO_TEAM_ID?.trim() || '99SW8E36CT';

const FAST_BUILD_PROPERTIES: Record<string, string> = {
  // Reuse compiled outputs (CMake, Kotlin, Java, dex) across builds.
  // Single biggest win for repeat builds; survives `./gradlew clean`.
  'org.gradle.caching': 'true',
  // Configure only the subprojects required for the requested tasks.
  'org.gradle.configureondemand': 'true',
  // Daemon is on by default; explicit for clarity.
  'org.gradle.daemon': 'true',
  // RN + new arch routinely needs >2GB; G1GC reduces long pauses.
  'org.gradle.jvmargs': '-Xmx4096m -XX:MaxMetaspaceSize=1024m -XX:+UseG1GC -Dfile.encoding=UTF-8',
  // Modern AGP defaults that drop transitive R class generation.
  'android.nonTransitiveRClass': 'true',
  'android.nonFinalResIds': 'true',
  // Run R8 on release builds. The generated app/build.gradle reads these
  // findProperty() flags and gates `minifyEnabled` / `shrinkResources` on
  // them; without these the e2e APK lands around 36 MB instead of ~20 MB.
  // No effect on debug builds.
  'android.enableMinifyInReleaseBuilds': 'true',
  'android.enableShrinkResourcesInReleaseBuilds': 'true',
  // Drop Fresco's animated-gif and webpsupport modules. The demo renders
  // no raster images (only an SVG via react-native-svg + icon fonts), so
  // shipping the GIF/WebP decoder .so files just wastes ~800 KB.
  // Static PNG/JPG support stays through Fresco's core pipeline.
  'expo.gif.enabled': 'false',
  'expo.webp.enabled': 'false',
  // Local dev only ever targets the connected device's ABI. Apple Silicon
  // emulators and most physical test devices are arm64-v8a. Override on
  // the CLI when building multi-arch release artifacts:
  //   ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64
  reactNativeArchitectures: 'arm64-v8a',
};

const withFastGradleProperties: ConfigPlugin = (cfg) =>
  withGradleProperties(cfg, (mod) => {
    for (const [key, value] of Object.entries(FAST_BUILD_PROPERTIES)) {
      const props = mod.modResults as GradlePropertiesItem[];
      const existing = props.findIndex((entry) => entry.type === 'property' && entry.key === key);
      const next: GradlePropertiesItem = { type: 'property', key, value };
      if (existing >= 0) {
        props[existing] = next;
      } else {
        props.push(next);
      }
    }
    return mod;
  });

// The OneSignal Android SDK caps firebase-messaging at 24.x but FID
// registration needs 25.1.2+, so the app has to force it.
const FIREBASE_MESSAGING_FORCE_MARKER = '// onesignal demo: force firebase-messaging for FID';

const withFirebaseMessagingForFid: ConfigPlugin = (cfg) =>
  withProjectBuildGradle(cfg, (mod) => {
    if (!mod.modResults.contents.includes(FIREBASE_MESSAGING_FORCE_MARKER)) {
      mod.modResults.contents += `
${FIREBASE_MESSAGING_FORCE_MARKER}
allprojects {
    configurations.all {
        resolutionStrategy.force 'com.google.firebase:firebase-messaging:25.1.3'
    }
}
`;
    }
    return mod;
  });

// `plugins` only accepts the JSON-serializable form (string or [string,
// props]) per the ExpoConfig type, so inline `ConfigPlugin` functions
// like `withFastGradleProperties` are applied by calling them on the
// finished config instead.
// Not in ExpoConfig's types. Expo 59.0.0 still needs it; 59.0.2 uses SPM by default.
const swiftPackageManagerExperiment = { swiftPackageManager: true };

export default ({ config, projectRoot }: ConfigContext): ExpoConfig => {
  // google-services.json is gitignored; E2E writes it from a secret.
  const googleServicesFile = existsSync(join(projectRoot, 'google-services.json'))
    ? './google-services.json'
    : undefined;
  // E2E sets FIREBASE_INSTALLATION_ID_ENABLED=true. The flag does nothing
  // without the default FirebaseApp from google-services.json.
  const firebaseInstallationIdEnabled =
    process.env.FIREBASE_INSTALLATION_ID_ENABLED?.trim().toLowerCase() === 'true';
  if (firebaseInstallationIdEnabled && !googleServicesFile) {
    throw new Error('FIREBASE_INSTALLATION_ID_ENABLED requires examples/demo/google-services.json');
  }

  const expoConfig = withFastGradleProperties({
    ...config,
    name: 'OneSignal Demo',
    slug: 'demo',
    version: '1.0.0',
    orientation: 'portrait',
    icon: './assets/images/icon.png',
    scheme: 'demo',
    userInterfaceStyle: 'automatic',
    ios: {
      appleTeamId: demoTeamId,
      icon: './assets/images/icon.png',
      bundleIdentifier: demoBundleId,
      infoPlist: {
        // For push notifications support when app is not in foreground
        UIBackgroundModes: ['remote-notification'],

        // For OneSignal location permissions
        NSLocationWhenInUseUsageDescription: 'This app uses your location to...',

        // Enable iOS Live Activities (ActivityKit). Required by the
        // OneSignalWidget extension; without this the widget runs but the
        // system never starts/updates activities.
        NSSupportsLiveActivities: true,
      },
      entitlements: {
        'aps-environment': apsEnvironment, // For push notifications support
      },
      supportsTablet: true,
    },
    android: {
      package: demoBundleId,
      googleServicesFile,
      // For OneSignal location permissions
      permissions: [
        'android.permission.ACCESS_COARSE_LOCATION',
        'android.permission.ACCESS_FINE_LOCATION',
      ],
    },
    plugins: [
      withOneSignal({
        mode: apsEnvironment,
        appGroupName: `group.${demoBundleId}.onesignal`, // Optional: If you had your own app group name, you can set it here
        nseBundleIdentifier: 'NSE', // Optional: Custom bundle identifier for the Notification Service Extension
        smallIcons: ['./assets/images/small_icon.png'], // Optional: Custom notification icon (left side icon)
        smallIconAccentColor: '#C0FFEE', // Optional: For Android only
        largeIcons: ['./assets/images/icon.png'], // Optional: For Android only (right side icon)
        sounds: ['./assets/vine_boom.wav'], // Optional: Custom notification sounds
        enableFirebaseInstallationId: firebaseInstallationIdEnabled, // Optional: Android FID registration (needs googleServicesFile)

        // Uncomment this to use the Objective-C version of the Notification Service Extension
        // iosNSEFilePath: './customNSE/NSE.m',

        liveActivities: {
          targetName: 'OneSignalWidget',
          bundleIdentifierSuffix: 'LA',
          widgetFilePath: './customWidget/LiveActivity.swift',
        },
      }),
      'expo-router',
      [
        'expo-font',
        {
          fonts: [
            './assets/fonts/GoogleSansFlex-Regular.ttf',
            './assets/fonts/GoogleSansFlex-Medium.ttf',
            './assets/fonts/GoogleSansFlex-SemiBold.ttf',
            './assets/fonts/GoogleSansFlex-Bold.ttf',
          ],
        },
      ],
      [
        'expo-splash-screen',
        {
          image: './assets/images/icon.png',
          imageWidth: 200,
          resizeMode: 'contain',
          backgroundColor: '#ffffff',
          dark: {
            backgroundColor: '#000000',
          },
        },
      ],
    ],
    experiments: {
      typedRoutes: true,
      reactCompiler: true,
      ...swiftPackageManagerExperiment,
    },
  });
  return withFirebaseMessagingForFid(expoConfig);
};
