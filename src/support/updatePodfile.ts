import fs from 'fs/promises';

import { FileManager } from './FileManager';
import {
  NSE_TARGET_NAME,
  nsePodfileSnippet,
  onesignalExtensionPodDependencies,
  OneSignalModuleExclusions,
} from './iosConstants';
import { OneSignalLog } from './OneSignalLog';

const MODULE_ENV_FLAGS = {
  disableLocation: 'ONESIGNAL_DISABLE_LOCATION',
  disableInAppMessages: 'ONESIGNAL_DISABLE_IN_APP_MESSAGES',
} as const satisfies Record<keyof OneSignalModuleExclusions, string>;

const MODULE_PROPS = Object.keys(MODULE_ENV_FLAGS) as (keyof OneSignalModuleExclusions)[];

const envFlagRegex = (envName: string) =>
  new RegExp(`^ENV\\[['"]${envName}['"]\\]\\s*=\\s*['"](true|false)['"]\\s*$`, 'm');

const ONESIGNAL_POD_LINE_REGEX = /^[ \t]*pod ['"]OneSignalXCFramework(?:\/[^'"]*)?['"].*\n?/gm;

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Reads which modules an existing target's OneSignalXCFramework pods leave out. */
function excludedModules(podLines: string[]): Required<OneSignalModuleExclusions> {
  const umbrella = podLines.some((line) => /pod ['"]OneSignalXCFramework['"]/.test(line));
  const includes = (subspec: string) =>
    umbrella ||
    podLines.some(
      (line) =>
        line.includes(`OneSignalXCFramework/${subspec}'`) ||
        line.includes(`OneSignalXCFramework/${subspec}"`),
    );
  return {
    disableLocation: !includes('OneSignalLocation'),
    disableInAppMessages: !includes('OneSignalInAppMessages'),
  };
}

/**
 * Rewrites the OneSignalXCFramework pods inside an existing `target` block so module
 * exclusions apply to targets written by an earlier prebuild. Other pods are left alone.
 * An unset exclusion keeps that module as the target has it, matching the Podfile env
 * line and Gradle property, which also keep their last value when the prop is removed.
 */
export function syncTargetOneSignalPods(
  podfile: string,
  targetName: string,
  exclusions: OneSignalModuleExclusions,
): string {
  const blockRegex = new RegExp(
    `^target ['"]${escapeRegExp(targetName)}['"] do\\n[\\s\\S]*?^end\\b`,
    'm',
  );
  return podfile.replace(blockRegex, (block) => {
    const firstPod = block.search(ONESIGNAL_POD_LINE_REGEX);
    if (firstPod === -1) {
      return block;
    }
    const current = excludedModules(block.match(ONESIGNAL_POD_LINE_REGEX) ?? []);
    const resolved = {
      disableLocation: exclusions.disableLocation ?? current.disableLocation,
      disableInAppMessages: exclusions.disableInAppMessages ?? current.disableInAppMessages,
    };
    const withoutPods = block.replace(ONESIGNAL_POD_LINE_REGEX, '');
    const pods = `  ${onesignalExtensionPodDependencies(resolved)}\n`;
    return withoutPods.slice(0, firstPod) + pods + withoutPods.slice(firstPod);
  });
}

/** Reads the module flags from the Podfile ENV lines. A missing line leaves that flag unset. */
function envExclusions(podfile: string): OneSignalModuleExclusions {
  const exclusions: OneSignalModuleExclusions = {};
  for (const prop of MODULE_PROPS) {
    const value = podfile.match(envFlagRegex(MODULE_ENV_FLAGS[prop]))?.[1];
    if (value != null) {
      exclusions[prop] = value === 'true';
    }
  }
  return exclusions;
}

/**
 * Appends the target when it is missing, otherwise syncs its OneSignal pods. A new target
 * takes an unset exclusion from the Podfile env line, so it matches the app target.
 */
export async function upsertExtensionPodTarget(
  iosPath: string,
  targetName: string,
  buildSnippet: (exclusions: OneSignalModuleExclusions) => string,
  exclusions: OneSignalModuleExclusions,
) {
  const podfilePath = `${iosPath}/Podfile`;
  const podfile = await FileManager.readFile(podfilePath);

  if (!new RegExp(`target ['"]${escapeRegExp(targetName)}['"]`).test(podfile)) {
    const fromEnv = envExclusions(podfile);
    const snippet = buildSnippet({
      disableLocation: exclusions.disableLocation ?? fromEnv.disableLocation,
      disableInAppMessages: exclusions.disableInAppMessages ?? fromEnv.disableInAppMessages,
    });
    await fs.appendFile(podfilePath, snippet);
    OneSignalLog.log(`${targetName} target added to Podfile.`);
    return;
  }

  const synced = syncTargetOneSignalPods(podfile, targetName, exclusions);
  if (synced !== podfile) {
    await fs.writeFile(podfilePath, synced);
    OneSignalLog.log(`${targetName} target OneSignal pods updated in Podfile.`);
  }
}

export function updatePodfile(iosPath: string, exclusions: OneSignalModuleExclusions = {}) {
  return upsertExtensionPodTarget(iosPath, NSE_TARGET_NAME, nsePodfileSnippet, exclusions);
}

/**
 * Writes an ENV line for each set flag, which react-native-onesignal's podspec reads.
 * An unset flag keeps the line from the last prebuild.
 */
export async function updatePodfileModuleFlags(
  iosPath: string,
  exclusions: OneSignalModuleExclusions,
) {
  const podfilePath = `${iosPath}/Podfile`;
  let podfile = await FileManager.readFile(podfilePath);

  for (const prop of MODULE_PROPS) {
    const value = exclusions[prop];
    if (value == null) {
      continue;
    }
    const envName = MODULE_ENV_FLAGS[prop];
    const line = `ENV['${envName}'] = '${value}'`;
    const regex = envFlagRegex(envName);
    podfile = regex.test(podfile) ? podfile.replace(regex, line) : `${line}\n${podfile}`;
  }

  await fs.writeFile(podfilePath, podfile);
}
