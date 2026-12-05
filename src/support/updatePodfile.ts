import fs from 'fs/promises';

import { FileManager } from './FileManager';
import {
  NSE_TARGET_NAME,
  NSE_PODFILE_REGEX,
  nsePodfileSnippet,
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

export async function updatePodfile(iosPath: string, exclusions: OneSignalModuleExclusions = {}) {
  const podfile = await FileManager.readFile(`${iosPath}/Podfile`);
  const matches = podfile.match(NSE_PODFILE_REGEX);

  if (matches) {
    OneSignalLog.log(`${NSE_TARGET_NAME} target already added to Podfile. Skipping...`);
    return;
  }

  await fs.appendFile(`${iosPath}/Podfile`, nsePodfileSnippet(exclusions));
  OneSignalLog.log(`${NSE_TARGET_NAME} target added to Podfile.`);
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
