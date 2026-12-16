import { readFileSync } from 'fs';
import { createRequire } from 'module';
import { resolve } from 'path';

/** First react-native-onesignal release that reads ONESIGNAL_DISABLE_IN_APP_MESSAGES. */
export const MIN_IN_APP_MESSAGES_EXCLUSION_VERSION = '5.7.0';

/** First react-native-onesignal release that ships a Package.swift. */
export const MIN_SWIFT_PACKAGE_VERSION = '5.6.0';

export function getInstalledReactNativeOneSignalVersion(projectRoot: string): string | undefined {
  try {
    const projectRequire = createRequire(resolve(projectRoot, 'package.json'));
    const packageJsonPath = projectRequire.resolve('react-native-onesignal/package.json');
    return JSON.parse(readFileSync(packageJsonPath, 'utf8')).version;
  } catch {
    return undefined;
  }
}

export function compareVersions(a: string, b: string): number {
  const toParts = (version: string) =>
    version
      .split('-')[0]
      .split('.')
      .map((part) => parseInt(part, 10) || 0);
  const left = toParts(a);
  const right = toParts(b);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
}

/** Throws when the installed react-native-onesignal is older than `minVersion`. Skips when it can't be resolved. */
export function assertMinReactNativeOneSignalVersion(
  projectRoot: string | undefined,
  minVersion: string,
  propName: string,
) {
  if (!projectRoot) {
    return;
  }
  const version = getInstalledReactNativeOneSignalVersion(projectRoot);
  if (version && compareVersions(version, minVersion) < 0) {
    throw new Error(
      `onesignal-expo-plugin: '${propName}' requires react-native-onesignal ${minVersion} or newer, but ${version} is installed. Upgrade react-native-onesignal or remove '${propName}'.`,
    );
  }
}
