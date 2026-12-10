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
const ONESIGNAL_DISABLE_IN_APP_MESSAGES_REGEX = new RegExp(
  `^${envFlagPattern('ONESIGNAL_DISABLE_IN_APP_MESSAGES')}\\s*$`,
  'm',
);

const ONESIGNAL_POD_LINE_REGEX = /^[ \t]*pod ['"]OneSignalXCFramework(?:\/[^'"]*)?['"].*\n?/gm;

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Rewrites the OneSignalXCFramework pods inside an existing `target` block so module
 * exclusions apply to targets written by an earlier prebuild. Other pods are left alone.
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
    const withoutPods = block.replace(ONESIGNAL_POD_LINE_REGEX, '');
    const pods = `  ${onesignalExtensionPodDependencies(exclusions)}\n`;
    return withoutPods.slice(0, firstPod) + pods + withoutPods.slice(firstPod);
  });
}

/** Appends `snippet` when the target is missing, otherwise syncs its OneSignal pods. */
export async function upsertExtensionPodTarget(
  iosPath: string,
  targetName: string,
  snippet: string,
  exclusions: OneSignalModuleExclusions,
) {
  const podfilePath = `${iosPath}/Podfile`;
  const podfile = await FileManager.readFile(podfilePath);

  if (!new RegExp(`target ['"]${escapeRegExp(targetName)}['"]`).test(podfile)) {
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
  return upsertExtensionPodTarget(
    iosPath,
    NSE_TARGET_NAME,
    nsePodfileSnippet(exclusions),
    exclusions,
  );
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
