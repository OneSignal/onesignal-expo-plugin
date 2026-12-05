import { ConfigContext, ExpoConfig } from '@expo/config';
import withOneSignal from 'onesignal-expo-plugin/plugin';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'OneSignal No-IAM Demo',
  slug: 'demo-no-iam',
  version: '1.0.0',
  orientation: 'portrait',
  scheme: 'demo-no-iam',
  userInterfaceStyle: 'automatic',
  ios: {
    appleTeamId: '99SW8E36CT',
    bundleIdentifier: 'com.onesignal.example',
    infoPlist: {
      UIBackgroundModes: ['remote-notification'],
    },
    entitlements: {
      'aps-environment': 'development',
    },
    supportsTablet: true,
  },
  android: {
    package: 'com.onesignal.example',
  },
  plugins: [
    withOneSignal({
      mode: 'development',
      disableInAppMessages: true,
      liveActivities: {
        targetName: 'OneSignalWidget',
        bundleIdentifierSuffix: 'LA',
      },
    }),
  ],
});
