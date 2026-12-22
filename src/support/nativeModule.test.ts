import fs from 'fs';
import path from 'path';

import { describe, expect, test } from 'vite-plus/test';

// The plugin ships a small native iOS module that Expo autolinks. These tests guard its packaging,
// because a mistake here only shows up as a failed `pod install` or a silent no-op in an app.

const ROOT = path.join(__dirname, '..', '..');
const IOS_DIR = path.join(ROOT, 'ios');

type ExpoModuleConfig = {
  platforms: string[];
  apple: { appDelegateSubscribers: string[] };
};

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8')) as T;
}

function iosFiles(extension: string): string[] {
  return fs.readdirSync(IOS_DIR).filter((file) => file.endsWith(extension));
}

function readIosFiles(extension: string): string {
  return iosFiles(extension)
    .map((file) => fs.readFileSync(path.join(IOS_DIR, file), 'utf8'))
    .join('\n');
}

describe('native iOS module', () => {
  test('is published with the package', () => {
    const { files } = readJson<{ files: string[] }>('package.json');

    expect(files).toEqual(expect.arrayContaining(['expo-module.config.json', 'ios']));
  });

  test('registers app delegate subscribers that exist in the Swift sources', () => {
    const config = readJson<ExpoModuleConfig>('expo-module.config.json');
    const swift = readIosFiles('.swift');

    expect(config.platforms).toEqual(['apple']);
    expect(config.apple.appDelegateSubscribers).not.toHaveLength(0);
    for (const subscriber of config.apple.appDelegateSubscribers) {
      expect(swift).toMatch(
        new RegExp(`public class ${subscriber}\\s*:\\s*ExpoAppDelegateSubscriber`),
      );
    }
  });

  test('has one podspec, in a directory Expo autolinking searches', () => {
    // Autolinking reads podspecs from the top-level directories of a package, not from its root.
    expect(iosFiles('.podspec')).toEqual(['OneSignalExpoPlugin.podspec']);
    expect(fs.readdirSync(ROOT).filter((file) => file.endsWith('.podspec'))).toEqual([]);
  });

  test('does not depend on the expo-notifications pod', () => {
    // The pod was renamed in Expo SDK 55, and apps without expo-notifications must still build.
    const podspec = readIosFiles('.podspec');
    const dependencies = [...podspec.matchAll(/s\.dependency\s+'([^']+)'/g)].map(
      (match) => match[1],
    );

    expect(dependencies).toEqual(['ExpoModulesCore']);
    expect(readIosFiles('.swift')).not.toMatch(/^import (EXNotifications|ExpoNotifications)$/m);
  });

  test('looks up expo-notifications under both of its Swift module names', () => {
    const swift = readIosFiles('.swift');

    expect(swift).toContain('"ExpoNotifications.NotificationCenterManager"');
    expect(swift).toContain('"EXNotifications.NotificationCenterManager"');
  });
});
