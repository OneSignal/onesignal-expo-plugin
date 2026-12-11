import fs from 'fs/promises';

import { FileManager } from './FileManager';
import {
  NSE_TARGET_NAME,
  nsePodfileSnippet,
  onesignalExtensionPodDependencies,
  OneSignalModuleExclusions,
} from './iosConstants';
import { OneSignalLog } from './OneSignalLog';

const envFlagPattern = (envName: string) =>
  `ENV\\[['"]${envName}['"]\\]\\s*=\\s*['"](?:true|false)['"]`;

const ONESIGNAL_DISABLE_LOCATION_REGEX = new RegExp(
  `^(?:${envFlagPattern('ONESIGNAL_DISABLE_LOCATION')}|\\$OneSignalDisableLocation\\s*=\\s*(?:true|false))\\s*$`,
  'm',
);
const ONESIGNAL_DISABLE_LOCATION_ENV_REGEX = new RegExp(
  `^${envFlagPattern('ONESIGNAL_DISABLE_LOCATION')}\\s*$`,
  'm',
);
const ONESIGNAL_DISABLE_IN_APP_MESSAGES_REGEX = new RegExp(
  `^${envFlagPattern('ONESIGNAL_DISABLE_IN_APP_MESSAGES')}\\s*$`,
  'm',
);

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

/** Reads the module exclusions an earlier prebuild left in the Podfile env lines. */
function envExclusions(podfile: string): OneSignalModuleExclusions {
  const flag = (regex: RegExp) => {
    const match = podfile.match(regex)?.[0];
    return match ? /true/.test(match) : undefined;
  };
  return {
    // react-native-onesignal reads only the ENV line, not the legacy global.
    disableLocation: flag(ONESIGNAL_DISABLE_LOCATION_ENV_REGEX),
    disableInAppMessages: flag(ONESIGNAL_DISABLE_IN_APP_MESSAGES_REGEX),
  };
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

async function setPodfileEnvFlag(
  iosPath: string,
  envName: string,
  existingRegex: RegExp,
  enabled: boolean,
) {
  const podfilePath = `${iosPath}/Podfile`;
  const podfile = await FileManager.readFile(podfilePath);
  const nextValue = `ENV['${envName}'] = '${enabled ? 'true' : 'false'}'`;

  if (existingRegex.test(podfile)) {
    await fs.writeFile(podfilePath, podfile.replace(existingRegex, nextValue));
    return;
  }

  await fs.writeFile(podfilePath, `${nextValue}\n${podfile}`);
}

export function updatePodfileLocationModule(iosPath: string, disableLocation: boolean) {
  return setPodfileEnvFlag(
    iosPath,
    'ONESIGNAL_DISABLE_LOCATION',
    ONESIGNAL_DISABLE_LOCATION_REGEX,
    disableLocation,
  );
}

export function updatePodfileInAppMessagesModule(iosPath: string, disableInAppMessages: boolean) {
  return setPodfileEnvFlag(
    iosPath,
    'ONESIGNAL_DISABLE_IN_APP_MESSAGES',
    ONESIGNAL_DISABLE_IN_APP_MESSAGES_REGEX,
    disableInAppMessages,
  );
}
