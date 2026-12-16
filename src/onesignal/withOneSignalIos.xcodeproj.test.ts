import { createRequire } from 'module';
import path from 'path';

import type { ExportedConfig, XcodeProject } from 'expo/config-plugins';
import { describe, expect, test } from 'vite-plus/test';

import { LIVE_ACTIVITY_TARGET_NAME, NSE_TARGET_NAME } from '../support/iosConstants';
import type { OneSignalPluginProps } from '../types';
import { withOneSignalIos } from './withOneSignalIos';

// expo/config-plugins is not mocked in this file, so withXcodeProject builds Expo's real mod chain.

// The same parser Expo uses for project.pbxproj; it ships no type declarations.
const xcode = createRequire(import.meta.url)('xcode') as { project(file: string): XcodeProject };
// A clean Expo project: one app target, no PBXTargetDependency or PBXContainerItemProxy section.
const FIXTURE = path.join(import.meta.dirname, '..', 'support', '__fixtures__', 'expo58.pbxproj');
const APP_TARGET_NAME = 'app';
const OTHER_EXTENSION_NAME = 'OtherWidget';

function loadProject(): XcodeProject {
  const project = xcode.project(FIXTURE);
  project.parseSync();
  return project;
}

/** Adds an extension target the way another config plugin would. */
function addExtensionTarget(project: XcodeProject, name: string) {
  const objects = project.hash.project.objects;
  objects.PBXTargetDependency = objects.PBXTargetDependency || {};
  objects.PBXContainerItemProxy = objects.PBXContainerItemProxy || {};
  project.addTarget(name, 'app_extension', name, `com.example.app.${name}`);
}

/**
 * Registers the plugin's mods, then runs the xcodeproj chain the way Expo's base mod does.
 * Expo runs the mod registered last first, so the Live Activity mod runs before the NSE mod.
 */
async function runXcodeProjectMods(
  project: XcodeProject,
  props: OneSignalPluginProps = { mode: 'development' },
) {
  const config: ExportedConfig = withOneSignalIos(
    { name: 'app', slug: 'app', ios: { bundleIdentifier: 'com.example.app' } },
    props,
  );
  await config.mods!.ios!.xcodeproj!({
    ...config,
    modResults: project,
    modRequest: {
      projectRoot: '/app',
      platformProjectRoot: '/app/ios',
      modName: 'xcodeproj',
      platform: 'ios',
      introspect: false,
    },
    modRawConfig: config,
  });
}

/** Lists targets in project order. addTarget stores names with quotes, so this strips them. */
function projectTargets(project: XcodeProject): { uuid: string; name: string }[] {
  return project
    .getFirstProject()
    .firstProject.targets.map(({ value, comment }: { value: string; comment: string }) => ({
      uuid: value,
      name: comment.replace(/"/g, ''),
    }));
}

/** Follows the app target's dependency on the named target to the record its targetProxy names. */
function expectDependencyResolves(project: XcodeProject, targetName: string) {
  const objects = project.hash.project.objects;
  const targetUuid = projectTargets(project).find(({ name }) => name === targetName)?.uuid;
  const dependency = project
    .getFirstTarget()
    .firstTarget.dependencies.map(
      ({ value }: { value: string }) => objects.PBXTargetDependency[value],
    )
    .find((record: { target: string }) => record.target === targetUuid);

  expect(dependency, `${targetName} dependency`).toBeDefined();
  expect(objects.PBXContainerItemProxy[dependency.targetProxy], `${targetName} proxy`).toEqual(
    expect.objectContaining({ isa: 'PBXContainerItemProxy', remoteGlobalIDString: targetUuid }),
  );
}

function recordTypes(section: Record<string, unknown>): string[] {
  return Object.values(section)
    .filter((record): record is { isa: string } => typeof record === 'object')
    .map((record) => record.isa);
}

describe('withOneSignalIos Xcode project', () => {
  test('keeps the container item proxy of an extension target that already exists', async () => {
    const project = loadProject();
    addExtensionTarget(project, OTHER_EXTENSION_NAME);

    await runXcodeProjectMods(project);

    expectDependencyResolves(project, OTHER_EXTENSION_NAME);
    expectDependencyResolves(project, NSE_TARGET_NAME);
  });

  test('resolves the Live Activity widget and NSE dependencies when both are added', async () => {
    const project = loadProject();

    await runXcodeProjectMods(project, { mode: 'development', liveActivities: {} });

    // The widget target comes first because Expo ran its mod before the NSE mod.
    expect(projectTargets(project).map(({ name }) => name)).toEqual([
      APP_TARGET_NAME,
      LIVE_ACTIVITY_TARGET_NAME,
      NSE_TARGET_NAME,
    ]);
    expectDependencyResolves(project, LIVE_ACTIVITY_TARGET_NAME);
    expectDependencyResolves(project, NSE_TARGET_NAME);
  });

  test('keeps target dependencies and container item proxies in separate sections', async () => {
    const project = loadProject();

    await runXcodeProjectMods(project);

    const { PBXTargetDependency, PBXContainerItemProxy } = project.hash.project.objects;
    expect(PBXContainerItemProxy).not.toBe(PBXTargetDependency);
    expect(recordTypes(PBXContainerItemProxy)).toEqual(['PBXContainerItemProxy']);
    expect(recordTypes(PBXTargetDependency)).toEqual(['PBXTargetDependency']);
  });
});
