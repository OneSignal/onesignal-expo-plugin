import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import path from 'path';

import type { XcodeProject } from 'expo/config-plugins';
import { afterEach, describe, expect, test } from 'vite-plus/test';

import {
  ONESIGNAL_XCFRAMEWORK_URL,
  addOneSignalPackageProduct,
  isSwiftPackageManagerEnabled,
} from './swiftPackage';

// The same parser Expo uses for project.pbxproj; it ships no type declarations.
const xcode = createRequire(import.meta.url)('xcode') as { project(file: string): XcodeProject };
const FIXTURE = path.join(__dirname, '__fixtures__', 'expo58.pbxproj');
const tempDirs: string[] = [];

function loadProject(file = FIXTURE) {
  const project = xcode.project(file);
  project.parseSync();
  return project;
}

function addExtensionTarget(project: ReturnType<typeof loadProject>, name: string): string {
  const objects = project.hash.project.objects;
  objects.PBXTargetDependency = objects.PBXTargetDependency || {};
  objects.PBXContainerItemProxy = objects.PBXContainerItemProxy || {};
  const target = project.addTarget(name, 'app_extension', name, `com.example.${name}`);
  project.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', target.uuid);
  return target.uuid;
}

function objectsOf(project: ReturnType<typeof loadProject>, isa: string) {
  return Object.entries(project.hash.project.objects[isa] ?? {}).filter(
    ([key]) => !key.endsWith('_comment'),
  ) as [string, Record<string, any>][];
}

function linkedProducts(project: ReturnType<typeof loadProject>, targetUuid: string) {
  const target = project.hash.project.objects.PBXNativeTarget[targetUuid];
  const deps = project.hash.project.objects.XCSwiftPackageProductDependency;
  return (target.packageProductDependencies ?? []).map(
    ({ value }: { value: string }) => deps[value].productName,
  );
}

function frameworkFileCount(project: ReturnType<typeof loadProject>, targetUuid: string) {
  const target = project.hash.project.objects.PBXNativeTarget[targetUuid];
  const phases = project.hash.project.objects.PBXFrameworksBuildPhase;
  const phase = target.buildPhases
    .map(({ value }: { value: string }) => phases[value])
    .find(Boolean);
  return phase.files.length;
}

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe('isSwiftPackageManagerEnabled', () => {
  test('falls back to experiments.swiftPackageManager when Expo has no Swift Package Manager check', () => {
    expect(
      isSwiftPackageManagerEnabled({ experiments: { swiftPackageManager: true } as any }),
    ).toBe(true);
    expect(isSwiftPackageManagerEnabled({ experiments: {} })).toBe(false);
    expect(isSwiftPackageManagerEnabled({})).toBe(false);
  });
});

describe('addOneSignalPackageProduct', () => {
  test('adds the package reference and links the product', () => {
    const project = loadProject();
    const nse = addExtensionTarget(project, 'OneSignalNotificationServiceExtension');

    addOneSignalPackageProduct(project, nse, 'OneSignalExtension');

    const refs = objectsOf(project, 'XCRemoteSwiftPackageReference');
    expect(refs).toHaveLength(1);
    expect(refs[0][1].repositoryURL).toBe(`"${ONESIGNAL_XCFRAMEWORK_URL}"`);
    expect(refs[0][1].requirement).toEqual({
      kind: 'upToNextMajorVersion',
      minimumVersion: '5.0.0',
    });
    expect(project.getFirstProject().firstProject.packageReferences).toEqual([
      { value: refs[0][0], comment: 'XCRemoteSwiftPackageReference "OneSignal-XCFramework"' },
    ]);
    expect(linkedProducts(project, nse)).toEqual(['OneSignalExtension']);
    expect(frameworkFileCount(project, nse)).toBe(1);
  });

  test('is idempotent and shares one package reference across targets', () => {
    const project = loadProject();
    const nse = addExtensionTarget(project, 'OneSignalNotificationServiceExtension');
    const widget = addExtensionTarget(project, 'OneSignalWidget');

    addOneSignalPackageProduct(project, nse, 'OneSignalExtension');
    addOneSignalPackageProduct(project, nse, 'OneSignalExtension');
    addOneSignalPackageProduct(project, widget, 'OneSignalFramework');

    expect(objectsOf(project, 'XCRemoteSwiftPackageReference')).toHaveLength(1);
    expect(objectsOf(project, 'XCSwiftPackageProductDependency')).toHaveLength(2);
    expect(linkedProducts(project, nse)).toEqual(['OneSignalExtension']);
    expect(linkedProducts(project, widget)).toEqual(['OneSignalFramework']);
    expect(frameworkFileCount(project, nse)).toBe(1);
  });

  test('reuses an existing reference to the same repository', () => {
    const project = loadProject();
    const nse = addExtensionTarget(project, 'OneSignalNotificationServiceExtension');
    const objects = project.hash.project.objects;
    objects.XCRemoteSwiftPackageReference = {
      EXISTING: {
        isa: 'XCRemoteSwiftPackageReference',
        repositoryURL: `"${ONESIGNAL_XCFRAMEWORK_URL}.git"`,
        requirement: { kind: 'exactVersion', version: '5.8.1' },
      },
    };

    addOneSignalPackageProduct(project, nse, 'OneSignalExtension');

    expect(objectsOf(project, 'XCRemoteSwiftPackageReference')).toHaveLength(1);
    expect(objectsOf(project, 'XCSwiftPackageProductDependency')[0][1].package).toBe('EXISTING');
  });

  test('writes a project that parses back with the links intact', () => {
    const project = loadProject();
    const nse = addExtensionTarget(project, 'OneSignalNotificationServiceExtension');
    addOneSignalPackageProduct(project, nse, 'OneSignalExtension');

    const dir = mkdtempSync(path.join(tmpdir(), 'onesignal-spm-'));
    tempDirs.push(dir);
    const file = path.join(dir, 'project.pbxproj');
    writeFileSync(file, project.writeSync());

    const reparsed = loadProject(file);
    expect(linkedProducts(reparsed, nse)).toEqual(['OneSignalExtension']);
    expect(objectsOf(reparsed, 'XCRemoteSwiftPackageReference')[0][1].requirement).toEqual({
      kind: 'upToNextMajorVersion',
      minimumVersion: '5.0.0',
    });
  });

  test('throws when the target has no Frameworks build phase', () => {
    const project = loadProject();
    const objects = project.hash.project.objects;
    objects.PBXTargetDependency = objects.PBXTargetDependency || {};
    objects.PBXContainerItemProxy = objects.PBXContainerItemProxy || {};
    const target = project.addTarget('Bare', 'app_extension', 'Bare', 'com.example.Bare');

    expect(() => addOneSignalPackageProduct(project, target.uuid, 'OneSignalExtension')).toThrow(
      /no Frameworks build phase/,
    );
  });
});
