import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { afterEach, describe, expect, test } from 'vite-plus/test';

import {
  assertMinReactNativeOneSignalVersion,
  MIN_IN_APP_MESSAGES_EXCLUSION_VERSION,
} from './reactNativeOneSignalVersion';

const tempDirs: string[] = [];

function makeProject(version?: string): string {
  const projectRoot = mkdtempSync(join(tmpdir(), 'onesignal-rn-version-'));
  tempDirs.push(projectRoot);
  writeFileSync(join(projectRoot, 'package.json'), JSON.stringify({ name: 'app' }));
  if (version) {
    const packageDir = join(projectRoot, 'node_modules', 'react-native-onesignal');
    mkdirSync(packageDir, { recursive: true });
    writeFileSync(
      join(packageDir, 'package.json'),
      JSON.stringify({ name: 'react-native-onesignal', version }),
    );
  }
  return projectRoot;
}

describe('assertMinReactNativeOneSignalVersion', () => {
  afterEach(() => {
    tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
  });

  test.each(['5.0.0', '5.6.1'])('fails for disableInAppMessages with %s', (version) => {
    expect(() =>
      assertMinReactNativeOneSignalVersion(
        makeProject(version),
        MIN_IN_APP_MESSAGES_EXCLUSION_VERSION,
        'disableInAppMessages',
      ),
    ).toThrow(
      `'disableInAppMessages' requires react-native-onesignal 5.7.0 or newer, but ${version} is installed`,
    );
  });

  test.each(['5.7.0', '5.7.1', '6.0.0'])('allows disableInAppMessages with %s', (version) => {
    expect(() =>
      assertMinReactNativeOneSignalVersion(
        makeProject(version),
        MIN_IN_APP_MESSAGES_EXCLUSION_VERSION,
        'disableInAppMessages',
      ),
    ).not.toThrow();
  });

  test('skips when react-native-onesignal cannot be resolved', () => {
    expect(() =>
      assertMinReactNativeOneSignalVersion(makeProject(), '5.7.0', 'disableInAppMessages'),
    ).not.toThrow();
    expect(() =>
      assertMinReactNativeOneSignalVersion(undefined, '5.7.0', 'disableInAppMessages'),
    ).not.toThrow();
  });
});
