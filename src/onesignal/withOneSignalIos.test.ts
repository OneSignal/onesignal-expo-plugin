import { mkdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import path from 'path';

import type { ExpoConfig } from 'expo/config';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vite-plus/test';

import { OneSignalLog } from '../support/OneSignalLog';
import type { OneSignalPluginProps } from '../types';

type DangerousModAction = (config: Record<string, unknown>) => unknown;

const iosDangerousMods = vi.hoisted((): DangerousModAction[] => []);
const xcodeProjectMods = vi.hoisted((): DangerousModAction[] => []);
// Stands in for IOSConfig.SwiftPackageManager, which Expo only exports from 59.
const expoSwiftPM = vi.hoisted(() => ({
  isSwiftPMEnabled: undefined as ((config: Partial<ExpoConfig>) => boolean) | undefined,
}));

vi.mock('expo/config-plugins', () => {
  const passthrough = (_config: unknown, _fn: unknown) => _config;
  return {
    withEntitlementsPlist: passthrough,
    withInfoPlist: passthrough,
    withXcodeProject: (config: unknown, action: DangerousModAction) => {
      xcodeProjectMods.push(action);
      return config;
    },
    withDangerousMod: (config: unknown, [platform, action]: [string, DangerousModAction]) => {
      if (platform === 'ios') {
        iosDangerousMods.push(action);
      }
      return config;
    },
    IOSConfig: {
      get SwiftPackageManager() {
        return expoSwiftPM.isSwiftPMEnabled && { isSwiftPMEnabled: expoSwiftPM.isSwiftPMEnabled };
      },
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
  async function prebuild(
    projectRoot: string,
    props: OneSignalPluginProps,
    overrides: Partial<ExpoConfig> = {},
  ) {
    const { withOneSignalIos } = await import('./withOneSignalIos');
    iosDangerousMods.length = 0;
    const config = withOneSignalIos(
      makeConfig({ ios: { bundleIdentifier: 'com.example.app' }, ...overrides }),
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

describe('withOneSignalIos Swift Package Manager', () => {
  const tempDirs: string[] = [];
  const INITIAL_PODFILE = "platform :ios, '15.1'\n";
  const spmConfig = {
    ios: { bundleIdentifier: 'com.example.app' },
    experiments: { swiftPackageManager: true },
  } as Partial<ExpoConfig>;
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    iosDangerousMods.length = 0;
    xcodeProjectMods.length = 0;
    logSpy = vi.spyOn(OneSignalLog, 'log').mockImplementation(() => {});
  });

  afterEach(async () => {
    expoSwiftPM.isSwiftPMEnabled = undefined;
    logSpy.mockRestore();
    await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function createProject(reactNativeOneSignalVersion: string): Promise<string> {
    const projectRoot = await mkdtemp(path.join(tmpdir(), 'onesignal-ios-spm-'));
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

  async function prebuild(
    projectRoot: string,
    props: OneSignalPluginProps,
    appConfig: Partial<ExpoConfig> = spmConfig,
  ) {
    const { withOneSignalIos } = await import('./withOneSignalIos');
    const config = withOneSignalIos(makeConfig(appConfig), props);
    for (const action of [...iosDangerousMods].reverse()) {
      await action({ ...config, modRequest: { projectRoot } });
    }
    const project = loadProject();
    for (const action of xcodeProjectMods) {
      await action({ ...config, modResults: project });
    }
    return project;
  }

  const FIXTURE = path.join(__dirname, '..', 'support', '__fixtures__', 'expo58.pbxproj');

  function loadProject(file = FIXTURE) {
    const xcode = createRequire(import.meta.url)('xcode');
    const project = xcode.project(file);
    project.parseSync();
    return project;
  }

  /** Writes and parses the project again, the way the next prebuild reads it. */
  async function reload(
    project: ReturnType<typeof loadProject>,
    edit: (text: string) => string = (text) => text,
  ) {
    const dir = await mkdtemp(path.join(tmpdir(), 'onesignal-pbxproj-'));
    tempDirs.push(dir);
    const file = path.join(dir, 'project.pbxproj');
    await writeFile(file, edit(project.writeSync()));
    return loadProject(file);
  }

  function targetNames(project: ReturnType<typeof loadProject>) {
    return Object.entries<Record<string, any>>(project.hash.project.objects.PBXNativeTarget)
      .filter(([key]) => !key.endsWith('_comment'))
      .map(([, target]) => String(target.name).replace(/"/g, ''));
  }

  function linkedProducts(project: ReturnType<typeof loadProject>, targetName: string) {
    const objects = project.hash.project.objects;
    const target = Object.values<Record<string, any>>(objects.PBXNativeTarget).find(
      (t) => typeof t === 'object' && String(t.name).replace(/"/g, '') === targetName,
    );
    if (!target) {
      throw new Error(`${targetName} is not in the project`);
    }
    return (target.packageProductDependencies ?? []).map(
      ({ value }: { value: string }) => objects.XCSwiftPackageProductDependency[value].productName,
    );
  }

  test('leaves the Podfile alone', async () => {
    const projectRoot = await createProject('5.7.0');

    await prebuild(projectRoot, {
      ...defaultProps,
      disableLocation: true,
      disableInAppMessages: true,
      liveActivities: {},
    });

    await expect(readFile(path.join(projectRoot, 'ios', 'Podfile'), 'utf8')).resolves.toBe(
      INITIAL_PODFILE,
    );
  });

  test('tells the user which env vars to set for disabled modules', async () => {
    const projectRoot = await createProject('5.7.0');

    await prebuild(projectRoot, {
      ...defaultProps,
      disableLocation: true,
      disableInAppMessages: true,
    });

    const messages = logSpy.mock.calls.map((call: unknown[]) => String(call[0])).join('\n');
    expect(messages).toContain('ONESIGNAL_DISABLE_LOCATION=true');
    expect(messages).toContain('ONESIGNAL_DISABLE_IN_APP_MESSAGES=true');
  });

  test('requires a react-native-onesignal version with a Package.swift', async () => {
    const projectRoot = await createProject('5.5.16');

    await expect(prebuild(projectRoot, defaultProps)).rejects.toThrow(
      'requires react-native-onesignal 5.6.0',
    );
  });

  test('links the OneSignal Swift package to the extension targets', async () => {
    const { withOneSignalIos } = await import('./withOneSignalIos');
    const config = withOneSignalIos(makeConfig(spmConfig), {
      ...defaultProps,
      liveActivities: {},
    });
    let project = loadProject();

    for (const action of xcodeProjectMods) {
      await action({ ...config, modResults: project });
    }
    // A second prebuild finds the targets already there and must not link twice.
    project = await reload(project);
    for (const action of xcodeProjectMods) {
      await action({ ...config, modResults: project });
    }

    expect(targetNames(project)).toEqual([
      'app',
      'OneSignalNotificationServiceExtension',
      'OneSignalWidget',
    ]);
    expect(linkedProducts(project, 'OneSignalNotificationServiceExtension')).toEqual([
      'OneSignalExtension',
    ]);
    expect(linkedProducts(project, 'OneSignalWidget')).toEqual(['OneSignalFramework']);
  });

  test('finds targets Xcode saved with quoted names on the next prebuild', async () => {
    const { withOneSignalIos } = await import('./withOneSignalIos');
    const config = withOneSignalIos(makeConfig({ ios: { bundleIdentifier: 'com.example.app' } }), {
      ...defaultProps,
      liveActivities: { targetName: 'My-Widget' },
    });
    let project = loadProject();

    for (const action of xcodeProjectMods) {
      await action({ ...config, modResults: project });
    }
    // Xcode keeps `name = "My-Widget"` but writes the comments unquoted.
    project = await reload(project, (text) =>
      text.replace(/\/\* "My-Widget" \*\//g, '/* My-Widget */'),
    );
    for (const action of xcodeProjectMods) {
      await action({ ...config, modResults: project });
    }

    expect(targetNames(project)).toEqual([
      'app',
      'OneSignalNotificationServiceExtension',
      'My-Widget',
    ]);
  });

  test('does not link the Swift package under CocoaPods', async () => {
    const { withOneSignalIos } = await import('./withOneSignalIos');
    const config = withOneSignalIos(
      makeConfig({ ios: { bundleIdentifier: 'com.example.app' } }),
      defaultProps,
    );
    const project = loadProject();

    for (const action of xcodeProjectMods) {
      await action({ ...config, modResults: project });
    }

    expect(linkedProducts(project, 'OneSignalNotificationServiceExtension')).toEqual([]);
    expect(project.hash.project.objects.XCRemoteSwiftPackageReference).toBeUndefined();
  });

  describe('when Expo reports Swift Package Manager itself', () => {
    beforeEach(() => {
      // Expo 59.0.2 behavior: on unless ios.useCocoaPods is true, whatever the experiment says.
      expoSwiftPM.isSwiftPMEnabled = (config) =>
        (config.ios as { useCocoaPods?: boolean } | undefined)?.useCocoaPods !== true;
    });

    test('uses Swift Package Manager by default', async () => {
      const projectRoot = await createProject('5.7.0');

      const project = await prebuild(
        projectRoot,
        { ...defaultProps, liveActivities: {} },
        { ios: { bundleIdentifier: 'com.example.app' } },
      );

      await expect(readFile(path.join(projectRoot, 'ios', 'Podfile'), 'utf8')).resolves.toBe(
        INITIAL_PODFILE,
      );
      expect(linkedProducts(project, 'OneSignalNotificationServiceExtension')).toEqual([
        'OneSignalExtension',
      ]);
      expect(linkedProducts(project, 'OneSignalWidget')).toEqual(['OneSignalFramework']);
    });

    test('stays on CocoaPods when ios.useCocoaPods is true', async () => {
      const projectRoot = await createProject('5.7.0');

      const project = await prebuild(
        projectRoot,
        { ...defaultProps, liveActivities: {} },
        {
          ios: { bundleIdentifier: 'com.example.app', useCocoaPods: true } as ExpoConfig['ios'],
          experiments: { swiftPackageManager: true } as ExpoConfig['experiments'],
        },
      );

      const podfile = await readFile(path.join(projectRoot, 'ios', 'Podfile'), 'utf8');
      expect(podfile).toContain("target 'OneSignalNotificationServiceExtension'");
      expect(podfile).toContain("target 'OneSignalWidget'");
      expect(linkedProducts(project, 'OneSignalNotificationServiceExtension')).toEqual([]);
      expect(project.hash.project.objects.XCRemoteSwiftPackageReference).toBeUndefined();
    });
  });
});
