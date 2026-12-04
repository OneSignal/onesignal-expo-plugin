import type { ExpoConfig } from 'expo/config';
import type { XcodeProject } from 'expo/config-plugins';

export const ONESIGNAL_XCFRAMEWORK_URL = 'https://github.com/OneSignal/OneSignal-XCFramework';
// react-native-onesignal pins an exact version; this range only has to contain it.
const ONESIGNAL_XCFRAMEWORK_REQUIREMENT = {
  kind: 'upToNextMajorVersion',
  minimumVersion: '5.0.0',
};

type PbxObject = Record<string, any>;
type PbxSection = Record<string, PbxObject | string>;

/** Expo prebuild switches the iOS project to Swift Package Manager when this experiment is on. */
export function isSwiftPackageManagerEnabled(config: Pick<ExpoConfig, 'experiments'>): boolean {
  return (
    (config.experiments as { swiftPackageManager?: boolean } | undefined)?.swiftPackageManager ===
    true
  );
}

function section(project: XcodeProject, isa: string): PbxSection {
  const objects = project.hash.project.objects;
  objects[isa] = objects[isa] ?? {};
  return objects[isa];
}

function entries(sec: PbxSection): [string, PbxObject][] {
  return Object.entries(sec).filter(
    (entry): entry is [string, PbxObject] => typeof entry[1] === 'object',
  );
}

function normalizeUrl(url: string): string {
  return url
    .replace(/^"|"$/g, '')
    .replace(/\.git$/, '')
    .replace(/\/$/, '')
    .toLowerCase();
}

function getOrAddPackageReference(project: XcodeProject): string {
  const refs = section(project, 'XCRemoteSwiftPackageReference');
  const existing = entries(refs).find(
    ([, ref]) =>
      normalizeUrl(String(ref.repositoryURL ?? '')) === normalizeUrl(ONESIGNAL_XCFRAMEWORK_URL),
  );
  if (existing) {
    return existing[0];
  }

  const uuid = project.generateUuid();
  const comment = 'XCRemoteSwiftPackageReference "OneSignal-XCFramework"';
  refs[uuid] = {
    isa: 'XCRemoteSwiftPackageReference',
    repositoryURL: `"${ONESIGNAL_XCFRAMEWORK_URL}"`,
    requirement: { ...ONESIGNAL_XCFRAMEWORK_REQUIREMENT },
  };
  refs[`${uuid}_comment`] = comment;

  const pbxProject = project.getFirstProject().firstProject;
  pbxProject.packageReferences = pbxProject.packageReferences ?? [];
  pbxProject.packageReferences.push({ value: uuid, comment });
  return uuid;
}

/**
 * Links an OneSignal-XCFramework product to a target. Safe to run on every prebuild.
 */
export function addOneSignalPackageProduct(
  project: XcodeProject,
  targetUuid: string,
  productName: string,
): void {
  const target = section(project, 'PBXNativeTarget')[targetUuid] as PbxObject | undefined;
  if (!target) {
    throw new Error(
      `Cannot link ${productName}: target ${targetUuid} is not in the Xcode project.`,
    );
  }

  const packageRef = getOrAddPackageReference(project);
  const deps = section(project, 'XCSwiftPackageProductDependency');
  target.packageProductDependencies = target.packageProductDependencies ?? [];
  const alreadyLinked = target.packageProductDependencies.some(({ value }: { value: string }) => {
    const dep = deps[value];
    return typeof dep === 'object' && dep.productName === productName;
  });
  if (alreadyLinked) {
    return;
  }

  const depUuid = project.generateUuid();
  deps[depUuid] = {
    isa: 'XCSwiftPackageProductDependency',
    package: packageRef,
    package_comment: 'XCRemoteSwiftPackageReference "OneSignal-XCFramework"',
    productName,
  };
  deps[`${depUuid}_comment`] = productName;
  target.packageProductDependencies.push({ value: depUuid, comment: productName });

  const buildFileUuid = project.generateUuid();
  const buildFileComment = `${productName} in Frameworks`;
  const buildFiles = section(project, 'PBXBuildFile');
  buildFiles[buildFileUuid] = {
    isa: 'PBXBuildFile',
    productRef: depUuid,
    productRef_comment: productName,
  };
  buildFiles[`${buildFileUuid}_comment`] = buildFileComment;

  const frameworksPhases = section(project, 'PBXFrameworksBuildPhase');
  const phaseUuid = (target.buildPhases ?? [])
    .map(({ value }: { value: string }) => value)
    .find((uuid: string) => typeof frameworksPhases[uuid] === 'object');
  if (!phaseUuid) {
    throw new Error(`Cannot link ${productName}: target has no Frameworks build phase.`);
  }
  const phase = frameworksPhases[phaseUuid] as PbxObject;
  phase.files = phase.files ?? [];
  phase.files.push({ value: buildFileUuid, comment: buildFileComment });
}
