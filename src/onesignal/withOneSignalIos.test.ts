import { mkdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';

import type { ExpoConfig } from 'expo/config';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vite-plus/test';

import { OneSignalLog } from '../support/OneSignalLog';
import type { OneSignalPluginProps } from '../types';

type DangerousModAction = (config: Record<string, unknown>) => unknown;

const iosDangerousMods = vi.hoisted((): DangerousModAction[] => []);

vi.mock('expo/config-plugins', () => {
  const passthrough = (_config: unknown, _fn: unknown) => _config;
  return {
    withEntitlementsPlist: passthrough,
    withInfoPlist: passthrough,
    withXcodeProject: passthrough,
    withDangerousMod: (config: unknown, [platform, action]: [string, DangerousModAction]) => {
      if (platform === 'ios') {
        iosDangerousMods.push(action);
      }
      return config;
    },
    IOSConfig: {
      Paths: { getSourceRoot: () => '' },
      XcodeUtils: {
        addResourceFileToGroup: ({ project }: { project: unknown }) => project,
      },
    },
  };
});

function makeConfig(overrides: Partial<ExpoConfig> = {}): ExpoConfig {
  return {
    name: 'TestApp',
    slug: 'test-app',
    ...overrides,
  };
}

const defaultProps: OneSignalPluginProps = {
  mode: 'production' as OneSignalPluginProps['mode'],
};

describe('withOneSignalIos', () => {
  test('does not throw when ios.bundleIdentifier is missing', async () => {
    const { withOneSignalIos } = await import('./withOneSignalIos');
    const config = makeConfig();

    expect(() => withOneSignalIos(config, defaultProps)).not.toThrow();
  });

  test('does not set config.extra when ios.bundleIdentifier is missing', async () => {
    const { withOneSignalIos } = await import('./withOneSignalIos');
    const config = makeConfig();

    const result = withOneSignalIos(config, defaultProps);
    expect(result.extra).toBeUndefined();
  });

  test('sets config.extra when ios.bundleIdentifier is present', async () => {
    const { withOneSignalIos } = await import('./withOneSignalIos');
    const config = makeConfig({
      ios: { bundleIdentifier: 'com.example.app' },
    });

    const result = withOneSignalIos(config, defaultProps);
    expect(result.extra?.eas?.build?.experimental?.ios?.appExtensions).toBeDefined();
  });

  test('does not add Live Activity extension when liveActivities is missing', async () => {
    const { withOneSignalIos } = await import('./withOneSignalIos');
    const config = makeConfig({
      ios: { bundleIdentifier: 'com.example.app' },
    });

    const result = withOneSignalIos(config, defaultProps);
    const appExtensions = result.extra?.eas?.build?.experimental?.ios?.appExtensions;
    expect(appExtensions).toHaveLength(1);
    expect(appExtensions?.[0].targetName).toBe('OneSignalNotificationServiceExtension');
  });

  test('adds default Live Activity extension when liveActivities is set', async () => {
    const { withOneSignalIos } = await import('./withOneSignalIos');
    const config = makeConfig({
      ios: { bundleIdentifier: 'com.example.app' },
    });
    const props: OneSignalPluginProps = {
      ...defaultProps,
      liveActivities: {},
    };

    const result = withOneSignalIos(config, props);
    const appExtensions = result.extra?.eas?.build?.experimental?.ios?.appExtensions;
    expect(appExtensions?.[1]).toEqual({
      targetName: 'OneSignalWidget',
      bundleIdentifier: 'com.example.app.OneSignalWidget',
      entitlements: {},
    });
  });

  test('adds custom Live Activity extension when target and suffix are set', async () => {
    const { withOneSignalIos } = await import('./withOneSignalIos');
    const config = makeConfig({
      ios: { bundleIdentifier: 'com.example.app' },
    });
    const props: OneSignalPluginProps = {
      ...defaultProps,
      liveActivities: {
        targetName: 'MyWidget',
        bundleIdentifierSuffix: 'widget',
      },
    };

    const result = withOneSignalIos(config, props);
    const appExtensions = result.extra?.eas?.build?.experimental?.ios?.appExtensions;
    expect(appExtensions?.[1]).toEqual({
      targetName: 'MyWidget',
      bundleIdentifier: 'com.example.app.widget',
      entitlements: {},
    });
  });
});

describe('resolveDevTeam', () => {
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    logSpy = vi.spyOn(OneSignalLog, 'log');
  });

  afterEach(() => {
    logSpy.mockRestore();
  });

  test('returns ios.appleTeamId when set', async () => {
    const { resolveDevTeam } = await import('./withOneSignalIos');
    const config = makeConfig({
      ios: {
        bundleIdentifier: 'com.example.app',
        appleTeamId: 'TEAM_FROM_CONFIG',
      },
    });

    expect(resolveDevTeam(config, defaultProps)).toBe('TEAM_FROM_CONFIG');
    expect(logSpy).not.toHaveBeenCalled();
  });

  test('prefers ios.appleTeamId over devTeam and warns devTeam is ignored', async () => {
    const { resolveDevTeam } = await import('./withOneSignalIos');
    const config = makeConfig({
      ios: {
        bundleIdentifier: 'com.example.app',
        appleTeamId: 'TEAM_FROM_CONFIG',
      },
    });
    const props: OneSignalPluginProps = {
      ...defaultProps,
      devTeam: 'TEAM_FROM_PROPS',
    };

    expect(resolveDevTeam(config, props)).toBe('TEAM_FROM_CONFIG');
    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(logSpy.mock.calls[0][0]).toContain('ignored');
  });

  test('falls back to devTeam and logs deprecation warning', async () => {
    const { resolveDevTeam } = await import('./withOneSignalIos');
    const config = makeConfig();
    const props: OneSignalPluginProps = {
      ...defaultProps,
      devTeam: 'TEAM_FROM_PROPS',
    };

    expect(resolveDevTeam(config, props)).toBe('TEAM_FROM_PROPS');
    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(logSpy.mock.calls[0][0]).toContain('deprecated');
  });

  test('returns undefined when neither is set', async () => {
    const { resolveDevTeam } = await import('./withOneSignalIos');
    const config = makeConfig();

    expect(resolveDevTeam(config, defaultProps)).toBeUndefined();
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe('withOneSignalIos Podfile mods', () => {
  const tempDirs: string[] = [];
  const INITIAL_PODFILE = "platform :ios, '15.1'\n";

  afterEach(async () => {
    iosDangerousMods.length = 0;
    await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function createProject(reactNativeOneSignalVersion: string): Promise<string> {
    const projectRoot = await mkdtemp(path.join(tmpdir(), 'onesignal-ios-'));
    tempDirs.push(projectRoot);
    const packageDir = path.join(projectRoot, 'node_modules', 'react-native-onesignal');
    await mkdir(packageDir, { recursive: true });
    await mkdir(path.join(projectRoot, 'ios'));
    await writeFile(path.join(projectRoot, 'package.json'), '{}');
    await writeFile(
      path.join(packageDir, 'package.json'),
      JSON.stringify({ name: 'react-native-onesignal', version: reactNativeOneSignalVersion }),
    );
    await writeFile(path.join(projectRoot, 'ios', 'Podfile'), INITIAL_PODFILE);
    return projectRoot;
  }

  const readPodfile = (projectRoot: string) =>
    readFile(path.join(projectRoot, 'ios', 'Podfile'), 'utf8');

  /** Runs the registered ios dangerous mods the way Expo does: last registered first. */
  async function prebuild(projectRoot: string, props: OneSignalPluginProps) {
    const { withOneSignalIos } = await import('./withOneSignalIos');
    iosDangerousMods.length = 0;
    const config = withOneSignalIos(
      makeConfig({ ios: { bundleIdentifier: 'com.example.app' } }),
      props,
    );
    for (const action of [...iosDangerousMods].reverse()) {
      await action({ ...config, modRequest: { projectRoot } });
    }
  }

  test('fails the in-app messages version check before writing the Podfile', async () => {
    const projectRoot = await createProject('5.6.1');

    await expect(
      prebuild(projectRoot, { ...defaultProps, disableInAppMessages: true }),
    ).rejects.toThrow('requires react-native-onesignal 5.7.0');
    await expect(readPodfile(projectRoot)).resolves.toBe(INITIAL_PODFILE);
  });

  test('keeps the NSE target excluded when the prop is removed', async () => {
    const projectRoot = await createProject('5.7.0');

    await prebuild(projectRoot, { ...defaultProps, disableInAppMessages: true });
    const excluded = await readPodfile(projectRoot);
    await prebuild(projectRoot, defaultProps);

    expect(excluded).toContain("ENV['ONESIGNAL_DISABLE_IN_APP_MESSAGES'] = 'true'");
    expect(excluded).not.toContain('OneSignalInAppMessages');
    await expect(readPodfile(projectRoot)).resolves.toBe(excluded);
  });
});
